import type { Brand, CompanyProfile, Organization, Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AccessError } from "@server/services/authorization/engine";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { boundedRead } from "@server/services/domain/query-bounds";
import { brandHasLinkedWork } from "@server/services/domain/company-structure";
import { jobsPinInput } from "@server/services/auth/jobs-phone";
import { createSecurityLimiter, securityKey } from "@server/services/security/rate-limit";
import { registryActions, registryFieldStamp } from "@server/services/domain/registry-audit";
import { createBossService } from "@server/services/group/boss-service";
import { requirePortalAccess } from "@server/services/portals/policy";
import { plainText } from "@server/services/security/plain-text";
import { navigationHref } from "@server/services/security/urls";
import { createEmployeeService } from "./employee";
import { addCompanyDivision, canCreateDirectoryDivision } from "./business-areas";
import { confirmDirectoryPin, requireUnusedDivision } from "./directory-deletion";
import { NiceJobsError } from "./input";
import { changeRecipientGroup, recipientGroupCommand, recipientGroupDirectory, recipientScopes } from "./recipient-groups";
import { managementDivisionIds } from "./management-scope";

export class RegistryConflictError extends NiceJobsError {
  constructor() { super("These details have changed. Reload the latest details before saving."); }
}
const id = z.string().min(1).max(200);
const scopeInput = z.object({ companyId: id.optional(), divisionId: id.optional() }).strict();
const registryTarget = { companyId: id, divisionId: id.optional() };
const editScope = { ...registryTarget, expected: z.string().min(1).max(100) };
const optionalText = (max: number) => plainText(max).nullable().optional().transform(value => value === "" ? null : value);
const website = z.string().trim().max(2048).refine(
  value => !value || (/^https?:\/\//i.test(value) && !/\s/u.test(value) && navigationHref(value) !== undefined),
  "Enter a valid HTTP or HTTPS website address."
).nullable().optional().transform(value => value === "" ? null : value);
const brandFields = { name: plainText(160, 1), description: optionalText(2000), website };
const independentFields = { ...brandFields, name: plainText(160, 1).transform(value => value.replace(/\s+/gu, " ")), legalName: optionalText(160) };
const editInput = z.discriminatedUnion("kind", [
  z.object({ ...editScope, kind: z.literal("delete-division"), recordId: id, currentPin: jobsPinInput }).strict(),
  z.object({ ...editScope, kind: z.literal("delete-brand"), recordId: id, currentPin: jobsPinInput }).strict(),
  z.object({ ...registryTarget, kind: z.literal("create-division"), name: z.string() }).strict(),
  z.object({ ...registryTarget, kind: z.literal("create-independent-company"), ...independentFields }).strict(),
  z.object({ ...editScope, kind: z.literal("independent-company"), recordId: id, ...independentFields }).strict(),
  z.object({ ...editScope, kind: z.literal("archive-independent-company"), recordId: id }).strict(),
  z.object({ ...editScope, kind: z.literal("company"), displayName: plainText(160, 1), legalName: optionalText(160), shortName: optionalText(160), companyType: optionalText(160), country: optionalText(160), region: optionalText(160), description: optionalText(2000) }).strict(),
  z.object({ ...editScope, kind: z.literal("brand"), brandId: id, ...brandFields }).strict(),
  z.object({ ...registryTarget, kind: z.literal("create-brand"), ...brandFields }).strict(),
  ...recipientGroupCommand.options,
]);

async function requireAvailableBrandName(db: Prisma.TransactionClient, companyId: string, name: string, editingId?: string) {
  // Serialize registry creates and renames under the same company before checking its names.
  await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${companyId} FOR UPDATE`;
  const [existing] = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Brand"
    WHERE "organizationId" = ${companyId} AND lower(name) = lower(${name})
      AND id IS DISTINCT FROM ${editingId ?? null}
    LIMIT 1`;
  if (existing) throw new NiceJobsError("That brand name is unavailable. Choose another name.");
}
function companyVersion(org: Organization, profile: CompanyProfile) {
  return `${org.updatedAt.toISOString()}|${profile.updatedAt.toISOString()}`;
}
function nextTimestamp(previous: Date) { return new Date(Math.max(Date.now(), previous.getTime() + 1)); }
function changes(current: CompanyProfile | Brand, fields: Record<string, string | null | undefined>) {
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== undefined && current[key as keyof typeof current] !== value)) as Record<string, string | null>;
}
const brandSelect = { id: true, name: true, slug: true, metadata: true, description: true, website: true, status: true, updatedAt: true } as const;

export function createRegistryDetails(client: PrismaClient) {
  const consume = createSecurityLimiter(client);
  async function registryScope(db: Prisma.TransactionClient, userId: string, scope: z.infer<typeof scopeInput>) {
    const b = await createEmployeeService(client).internal.boundary(db, userId);
    if (scope.companyId && scope.companyId !== b.company.id) throw new AccessError("Company unavailable");
    const ids = managementDivisionIds(b.ctx, b.company.id, scope.divisionId, "nicejobs.command.read");
    if (!ids.length) throw new AccessError("Company registry unavailable");
    const has = (key: string, orgId = b.company.id) => b.ctx.organizationIds(key).includes(orgId);
    const readBrand = has("brand.read"), readCompany = has("company.read");
    const manageBrand = readBrand && has("brand.manage"), manageCompany = readCompany && has("company.manage");
    const careerId = b.product.division!.id;
    const careerVisible = ids.includes(careerId);
    const readIndependent = careerVisible && (readCompany || has("company.read", careerId));
    const manageIndependent = manageCompany || (has("company.read", careerId) && has("company.manage", careerId));
    const readCareerBrand = careerVisible && (readBrand || has("brand.read", careerId));
    const manageCareerBrand = careerVisible && (manageBrand || (has("brand.read", careerId) && has("brand.manage", careerId)));
    // A standalone registry entry has no product link to determine which division owns it.
    const careerMarker = JSON.stringify({ niceJobsRegistryDivisionId: careerId });
    const isCareerBrand = (row: Pick<Brand, "slug" | "metadata">) => row.slug === "nice-jobs" || row.metadata === careerMarker;
    let editor = false;
    try {
      const actor = await requirePortalAccess(db, userId, "jobs");
      if (!actor.directorAppointment) await createBossService(client).authority(userId, db);
      editor = true;
    } catch (error) { if (!(error instanceof AccessError)) throw error; }
    const where: Prisma.BrandWhereInput = { organizationId: b.company.id, OR: [
      { slug: { in: careerVisible ? ["nice-jobs"] : [] } },
      ...(readCareerBrand ? [{ metadata: careerMarker }] : []),
      ...(readBrand ? [{ products: { some: { organizationId: b.company.id, divisionId: { in: ids } } } }] : [])
    ] };
    const manageDivisions = editor && canCreateDirectoryDivision(b);
    const manageStructure = has("organization.manage");
    const postingDivisions = b.ctx.organizationIds("nicejobs.job.create");
    // A delegated posting administrator manages only NICEJOBS-created divisions in their posting scope.
    const created = manageDivisions && !manageStructure ? await boundedRead(take => db.operationalEvent.findMany({
      where: { organizationId: b.company.id, eventType: "nicejobs.business_area.created", entityType: "Organization",
        entityId: { in: scope.divisionId ? postingDivisions.filter(id => id === scope.divisionId) : postingDivisions } },
      select: { entityId: true }, orderBy: { id: "asc" }, take,
    })) : [];
    const managedAreas = new Set(created.map(event => event.entityId));
    return { b, editor, where, readCompany, editCompany: editor && manageCompany, careerMarker, careerId,
      canCreateDivision: manageDivisions && !scope.divisionId,
      canDeleteDivision: (id: string) => manageDivisions && id !== careerId && (!scope.divisionId || scope.divisionId === id) && (manageStructure || managedAreas.has(id)),
      readIndependent, editIndependent: editor && readIndependent && manageIndependent,
      canCreateBrand: editor && manageCareerBrand,
      canReadBrand: (row: Pick<Brand, "slug" | "metadata">) => readBrand || (readCareerBrand && isCareerBrand(row)),
      canEditBrand: (row: Pick<Brand, "slug" | "metadata" | "status">) =>
        editor && row.status !== "ARCHIVED" && (manageBrand || (manageCareerBrand && isCareerBrand(row))) };
  }

  async function companyRegistry(userId: string, raw: unknown = {}) {
    const input = scopeInput.parse(raw);
    const scope = await registryScope(client, userId, input);
    const { b } = scope;
    // The registry also lists division names available through posting and messaging.
    const divisionIds = b.ctx.organizationIds("organization.manage").includes(b.company.id) ? undefined :
      [...new Set([...b.ctx.organizationIds("organization.read"), ...b.ctx.organizationIds("nicejobs.job.create"), ...recipientScopes(b, input.divisionId).divisions])];
    const [rows, divisions, independentCompanies, recipientGroups] = await Promise.all([
      boundedRead(take => client.brand.findMany({ where: scope.where, select: brandSelect, orderBy: [{ name: "asc" }, { id: "asc" }], take })),
      boundedRead(take => client.organization.findMany({
        where: { parentId: b.company.id, type: "DIVISION", status: "ACTIVE", id: { in: divisionIds, equals: input.divisionId } },
        select: { id: true, name: true, updatedAt: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take,
      })),
      scope.readIndependent ? boundedRead(take => client.niceJobsIndependentCompany.findMany({
        where: { registryOrganizationId: scope.careerId, archivedAt: null },
        select: { id: true, name: true, legalName: true, website: true, description: true, updatedAt: true },
        orderBy: [{ name: "asc" }, { id: "asc" }], take,
      })) : [],
      recipientGroupDirectory(client, b, input.divisionId, scope.editor),
    ]);
    const profile = b.company.company!;
    const { displayName, legalName, shortName, companyType, country, region, description } = profile;
    return { recipientGroups, divisions: divisions.map(({ updatedAt, ...division }) => ({ ...division,
        expected: updatedAt.toISOString(), canDelete: scope.canDeleteDivision(division.id), required: division.id === scope.careerId })),
      canCreateDivision: scope.canCreateDivision, canManageIndependent: scope.editIndependent,
      independentCompanies: independentCompanies.map(({ updatedAt, ...row }) => ({ ...row, expected: updatedAt.toISOString() })),
      company: b.company.name, companyId: b.company.id, canCreateBrand: scope.canCreateBrand,
      profile: scope.readCompany ? { displayName, legalName, shortName, companyType, country, region, description, canEdit: scope.editCompany, expected: companyVersion(b.company, profile) } : null,
      brands: rows.map(row => ({ id: row.id, name: row.name, status: row.status, description: scope.canReadBrand(row) ? row.description : null, website: scope.canReadBrand(row) ? row.website : null,
        canEdit: scope.canEditBrand(row), canDelete: row.slug !== "nice-jobs" && scope.canEditBrand(row), expected: row.updatedAt.toISOString() })) };
  }

  async function updateRegistry(userId: string, raw: unknown) {
    const input = editInput.parse(raw);
    const deleting = input.kind === "delete-division" || input.kind === "delete-brand";
    // This budget must commit even when an incorrect PIN rolls back the mutation.
    if (deleting) await consume(securityKey("nicejobs:directory-delete:pin", userId), 5, 900);
    try {
      await client.$transaction(async db => {
        const scope = await registryScope(db, userId, input);
        const { company, personId } = scope.b;
        if (input.kind === "delete-division" || input.kind === "delete-brand") {
          const id = input.recordId;
          if (input.kind === "delete-division") {
            if (!scope.canDeleteDivision(id)) throw new AccessError("Division deletion is unavailable.");
            await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${id} AND "parentId" = ${company.id} FOR UPDATE`;
            const row = await db.organization.findFirst({ where: { id, type: "DIVISION", parentId: company.id, status: "ACTIVE" } });
            if (!row || row.updatedAt.toISOString() !== input.expected) throw new RegistryConflictError();
            await confirmDirectoryPin(db, userId, input.currentPin);
            await requireUnusedDivision(db, id);
            await db.organization.update({ where: { id }, data: { status: "ARCHIVED", updatedAt: nextTimestamp(row.updatedAt) } });
          } else {
            await db.$queryRaw`SELECT id FROM "Brand" WHERE id = ${id} AND "organizationId" = ${company.id} FOR UPDATE`;
            const row = await db.brand.findFirst({ where: { ...scope.where, id } });
            if (!row || row.slug === "nice-jobs" || !scope.canEditBrand(row)) throw new AccessError("Brand deletion is unavailable.");
            if (row.updatedAt.toISOString() !== input.expected) throw new RegistryConflictError();
            await confirmDirectoryPin(db, userId, input.currentPin);
            if (await brandHasLinkedWork(db, id)) throw new NiceJobsError("This brand has linked work or employee assignments. Move those links before deleting it.");
            await db.brand.update({ where: { id }, data: { status: "ARCHIVED", updatedAt: nextTimestamp(row.updatedAt) } });
          }
          await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: personId, organizationId: company.id,
            action: input.kind === "delete-division" ? "nicejobs.registry.division.archived" : "nicejobs.registry.brand.archived",
            entityType: input.kind === "delete-division" ? "Organization" : "Brand", entityId: id, result: "SUCCESS" }) });
          return;
        }
        if (input.kind === "create-division") {
          if (!scope.canCreateDivision) throw new AccessError("Division creation is unavailable in this scope.");
          await addCompanyDivision(db, scope.b, input.name, "directory");
          return;
        }
        if (input.kind === "create-independent-company" || input.kind === "independent-company" || input.kind === "archive-independent-company") {
          if (!scope.editIndependent) throw new AccessError("Company directory management is unavailable.");
          const registryOrganizationId = scope.careerId;
          let entityId: string;
          if (input.kind === "create-independent-company") {
            const { name, legalName, website, description } = input;
            const row = await db.niceJobsIndependentCompany.create({ data: { registryOrganizationId, name, legalName, website, description }, select: { id: true } });
            entityId = row.id;
          } else {
            const row = await db.niceJobsIndependentCompany.findFirst({ where: { id: input.recordId, registryOrganizationId, archivedAt: null } });
            if (!row) throw new AccessError("Company unavailable.");
            if (input.expected !== row.updatedAt.toISOString()) throw new RegistryConflictError();
            const updatedAt = nextTimestamp(row.updatedAt);
            const saved = await db.niceJobsIndependentCompany.updateMany({
              where: { id: row.id, registryOrganizationId, updatedAt: row.updatedAt, archivedAt: null },
              data: input.kind === "archive-independent-company" ? { archivedAt: updatedAt, updatedAt } :
                { name: input.name, legalName: input.legalName, description: input.description, website: input.website, updatedAt },
            });
            if (!saved.count) throw new RegistryConflictError();
            entityId = row.id;
          }
          const operation = input.kind === "independent-company" ? "updated" : input.kind === "create-independent-company" ? "created" : "archived";
          await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: personId,
            organizationId: registryOrganizationId, action: "nicejobs.directory.company." + operation, entityType: "NiceJobsIndependentCompany", entityId, result: "SUCCESS" }) });
          return;
        }
        if (input.kind === "create-company-group" || input.kind === "create-division-group" || input.kind === "archive-company-group" || input.kind === "archive-division-group") {
          await changeRecipientGroup(db, scope.b, scope.editor, input);
          return;
        }
        if (input.kind === "create-brand") {
          if (!scope.canCreateBrand) throw new AccessError("Brand creation is unavailable.");
          const { name, description, website } = input;
          await requireAvailableBrandName(db, company.id, name);
          const brand = await db.brand.create({ data: { organizationId: company.id, name, slug: "nicejobs-brand-" + randomUUID(), description, website, metadata: scope.careerMarker }, select: { id: true } });
          await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: personId, organizationId: company.id,
            action: "nicejobs.registry.brand.created", entityId: brand.id, entityType: "Brand", result: "SUCCESS", metadata: { divisionId: scope.careerId } }) });
          return;
        }
        let entityId: string, patch: Record<string, string | null>;
        if (input.kind === "company") {
          if (!scope.editCompany) throw new AccessError("Company editing is unavailable.");
          const profile = company.company!;
          if (companyVersion(company, profile) !== input.expected) throw new RegistryConflictError();
          const { displayName, legalName, shortName, companyType, country, region, description } = input;
          patch = changes(profile, { displayName, legalName, shortName, companyType, country, region, description });
          if (!Object.keys(patch).length) return;
          const saved = await db.companyProfile.updateMany({ where: { id: profile.id, organizationId: company.id, updatedAt: profile.updatedAt }, data: { ...patch, updatedAt: nextTimestamp(profile.updatedAt) } });
          if (!saved.count) throw new RegistryConflictError();
          if ("displayName" in patch || "description" in patch) {
            const org = await db.organization.updateMany({ where: { id: company.id, updatedAt: company.updatedAt }, data: {
              ...("displayName" in patch && { name: displayName }), ...("description" in patch && { description }), updatedAt: nextTimestamp(company.updatedAt)
            } });
            if (!org.count) throw new RegistryConflictError();
          }
          entityId = profile.id;
        } else {
          const brand = await db.brand.findFirst({ where: { ...scope.where, id: input.brandId, status: { not: "ARCHIVED" } } });
          if (!brand) throw new AccessError("Brand unavailable.");
          if (!scope.canEditBrand(brand)) throw new AccessError("Brand editing is unavailable.");
          if (brand.updatedAt.toISOString() !== input.expected) throw new RegistryConflictError();
          const { name, website, description } = input;
          patch = changes(brand, { name, website, description });
          if (!Object.keys(patch).length) return;
          if ("name" in patch) await requireAvailableBrandName(db, company.id, name, brand.id);
          const saved = await db.brand.updateMany({ where: { id: brand.id, organizationId: company.id, updatedAt: brand.updatedAt }, data: { ...patch, updatedAt: nextTimestamp(brand.updatedAt) } });
          if (!saved.count) throw new RegistryConflictError();
          entityId = brand.id;
        }
        const stamps: Record<string, string> = {};
        for (const field of ["displayName", "legalName", "description", "name", "website"] as const) {
          if (field in patch) stamps[`${field}Stamp`] = registryFieldStamp(field, patch[field]);
        }
        await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: personId, organizationId: company.id, action: registryActions[input.kind], entityId, entityType: input.kind === "company" ? "CompanyProfile" : "Brand", result: "SUCCESS", metadata: { fields: Object.keys(patch), divisionId: input.divisionId ?? null, ...stamps } }) });
      }, deleting ? { isolationLevel: "Serializable", timeout: 30_000 } : undefined);
    } catch (error) {
      if ((input.kind === "create-independent-company" || input.kind === "independent-company") && error instanceof Error && "code" in error && error.code === "P2002")
        throw new NiceJobsError("An independent company already uses that name.");
      if (error instanceof Error && "code" in error && error.code === "P2034") throw new RegistryConflictError();
      throw error;
    }
  }
  return { companyRegistry, updateRegistry };
}
