import type { Brand, CompanyProfile, Organization, Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AccessError } from "@server/services/authorization/engine";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { boundedRead } from "@server/services/domain/query-bounds";
import { registryActions, registryFieldStamp } from "@server/services/domain/registry-audit";
import { createBossService } from "@server/services/group/boss-service";
import { requirePortalAccess } from "@server/services/portals/policy";
import { plainText } from "@server/services/security/plain-text";
import { navigationHref } from "@server/services/security/urls";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";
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
const editInput = z.discriminatedUnion("kind", [
  z.object({ ...editScope, kind: z.literal("company"), displayName: plainText(160, 1), legalName: optionalText(160), shortName: optionalText(160), companyType: optionalText(160), country: optionalText(160), region: optionalText(160), description: optionalText(2000) }).strict(),
  z.object({ ...editScope, kind: z.literal("brand"), brandId: id, ...brandFields }).strict(),
  z.object({ ...registryTarget, kind: z.literal("create-brand"), ...brandFields }).strict()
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
    const readCareerBrand = careerVisible && (readBrand || has("brand.read", careerId));
    const manageCareerBrand = careerVisible && (manageBrand || (has("brand.read", careerId) && has("brand.manage", careerId)));
    // A standalone registry entry has no product link to determine which division owns it.
    const careerMarker = JSON.stringify({ niceJobsRegistryDivisionId: careerId });
    const isCareerBrand = (row: Pick<Brand, "slug" | "metadata">) => row.slug === "nice-jobs" || row.metadata === careerMarker;
    let editor = false;
    if (manageBrand || manageCareerBrand || manageCompany) {
      try {
        const actor = await requirePortalAccess(db, userId, "jobs");
        if (!actor.directorAppointment) await createBossService(client).authority(userId, db);
        editor = true;
      } catch (error) { if (!(error instanceof AccessError)) throw error; }
    }
    const where: Prisma.BrandWhereInput = { organizationId: b.company.id, OR: [
      { slug: { in: careerVisible ? ["nice-jobs"] : [] } },
      ...(readCareerBrand ? [{ metadata: careerMarker }] : []),
      ...(readBrand ? [{ products: { some: { organizationId: b.company.id, divisionId: { in: ids } } } }] : [])
    ] };
    return { b, where, readCompany, editCompany: editor && manageCompany, careerMarker, careerId,
      canCreateBrand: editor && manageCareerBrand,
      canReadBrand: (row: Pick<Brand, "slug" | "metadata">) => readBrand || (readCareerBrand && isCareerBrand(row)),
      canEditBrand: (row: Pick<Brand, "slug" | "metadata" | "status">) =>
        editor && row.status !== "ARCHIVED" && (manageBrand || (manageCareerBrand && isCareerBrand(row))) };
  }

  async function companyRegistry(userId: string, raw: unknown = {}) {
    const scope = await registryScope(client, userId, scopeInput.parse(raw));
    const { b } = scope;
    const rows = await boundedRead(take => client.brand.findMany({ where: scope.where, select: brandSelect, orderBy: [{ name: "asc" }, { id: "asc" }], take }));
    const profile = b.company.company!;
    const { displayName, legalName, shortName, companyType, country, region, description } = profile;
    return { company: b.company.name, companyId: b.company.id, canCreateBrand: scope.canCreateBrand,
      profile: scope.readCompany ? { displayName, legalName, shortName, companyType, country, region, description, canEdit: scope.editCompany, expected: companyVersion(b.company, profile) } : null,
      brands: rows.map(row => ({ id: row.id, name: row.name, status: row.status, description: scope.canReadBrand(row) ? row.description : null, website: scope.canReadBrand(row) ? row.website : null,
        canEdit: scope.canEditBrand(row), expected: row.updatedAt.toISOString() })) };
  }

  async function updateRegistry(userId: string, raw: unknown) {
    const input = editInput.parse(raw);
    try {
      await client.$transaction(async db => {
        const scope = await registryScope(db, userId, input);
        const { company, personId } = scope.b;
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
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2034") throw new RegistryConflictError();
      throw error;
    }
  }
  return { companyRegistry, updateRegistry };
}
