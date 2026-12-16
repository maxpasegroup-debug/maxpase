import type { Prisma, PrismaClient } from "@prisma/client";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { z } from "zod";
import { participantStatuses } from "@client/lib/admission-tracker";
import { profileMatchesJob } from "@client/lib/job-offer-matching";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { requirePortalAccess } from "@server/services/portals/policy";
import { plainText } from "@server/services/security/plain-text";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { createEmployeeService } from "./employee";
import { createApplicationService } from "./applications";
import { automaticOfferPolicy, matchedParticipantScope, matchingDivisionAccess } from "./automatic-offer-policy";
import { journeyProfile } from "./journey-profile";
import { opportunityProfile } from "./opportunity-configuration";
import { storedConfiguration } from "./programme-checklist";
import { NiceJobsError } from "./input";

const id = z.string().trim().min(1).max(120);
const details = z.object({
  programmeId: id, name: plainText(160, 1), status: z.enum(participantStatuses),
  phone: z.string().trim().max(40).transform(value => {
    if (!value) return null;
    const number = parsePhoneNumberFromString(value, { defaultCountry: "IN", extract: false });
    if (!number?.isValid()) throw new NiceJobsError("Enter a valid phone number, including the country code for numbers outside India.");
    return number.number;
  }),
  email: z.union([z.literal(""), z.string().trim().email().max(254)]).transform(value => value.toLowerCase() || null),
  notes: plainText(2000).transform(value => value || null),
});
const command = z.discriminatedUnion("intent", [
  details.extend({ intent: z.literal("create"), requestId: z.uuid() }).strict(),
  details.extend({ intent: z.literal("update"), id, revision: z.number().int().nonnegative() }).strict(),
]);
const programmeLabel = { id: true, name: true } as const;
type Job = { templateId: string; divisionId: string; roleId: string | null; activePlacement: boolean };
const areaKey = (postingId: string, divisionId: string) => JSON.stringify([postingId, divisionId]);

export function createTrackerParticipants(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  const applications = createApplicationService(client).internal;

  async function matchingProgrammeIds(db: Prisma.TransactionClient, b: Awaited<ReturnType<typeof employee.boundary>>,
    excludedAreas: Set<string>) {
    const careerId = b.product.division!.id;
    if (!(await b.ctx.decide("nicejobs.application.self", { organizationId: careerId })).allowed) return [];
    const candidate = await db.user.findFirst({ where: { id: b.userId, ...matchedParticipantScope(careerId) },
      select: { person: { select: { metadata: true } } } });
    if (!candidate?.person) return [];
    const profile = journeyProfile(candidate.person.metadata).applicant;

    const versions = await db.niceJobsVersion.findMany({
      where: { status: "PUBLISHED", publishedAt: { not: null }, configuration: { contains: '"programmeIds"' },
        publishedFor: { is: { companyId: b.company.id, productId: b.product.id, status: "PUBLISHED", visibility: "PUBLIC" } },
        areas: { some: { division: { type: "DIVISION", status: "ACTIVE", parentId: b.company.id, ...matchingDivisionAccess({ personId: b.personId }) } } } },
      select: { templateId: true, configuration: true, engagement: true, description: true, areas: { select: { divisionId: true } },
        template: { select: { code: true, publishedVersionId: true } } },
    });
    if (!versions.length) return [];
    const exclusions = await db.niceJobsApplication.findMany({ where: { candidateId: b.personId, companyId: b.company.id,
      area: { version: { templateId: { in: versions.map(v => v.templateId) } } },
      OR: [{ status: { in: ["REJECTED", "WITHDRAWN", "CLOSED", "OFFER_DECLINED"] } }, { eligibilityStatus: "INELIGIBLE" }, { screeningStatus: "FAILED" }] },
      select: { postingRoleId: true, divisionId: true, area: { select: { version: { select: { templateId: true } } } } } });
    const excludedRoles = new Set(exclusions.map(row => JSON.stringify([row.area.version.templateId, row.divisionId, row.postingRoleId])));
    const matchingRoles = versions.flatMap(version => {
      const policy = automaticOfferPolicy(version);
      if (!policy || policy.profile.legalEmployer.organizationId !== b.company.id || !profileMatchesJob(policy.criteria, profile)) return [];
      const divisionId = version.areas[0].divisionId;
      if (excludedAreas.has(areaKey(version.templateId, divisionId))) return [];
      return policy.roles.filter(role => role.programmeIds?.length && !excludedRoles.has(JSON.stringify([version.templateId, divisionId, role.id])));
    });
    const completed = matchingRoles.some(role => role.minimumCompletedLevels) ? await applications.completedLevels(db, b) : 0;
    return matchingRoles.flatMap(role => (role.minimumCompletedLevels ?? 0) <= completed ? role.programmeIds ?? [] : []);
  }

  async function programmeAccess(db: Prisma.TransactionClient, userId: string) {
    const b = await employee.boundary(db, userId);
    const template = { companyId: b.company.id, productId: b.product.id, status: { not: "ARCHIVED" } };
    const programmeScope = { companyOrganizationId: b.company.id };
    const active = { ...programmeScope, status: "ACTIVE", division: { status: "ACTIVE", type: "DIVISION", parentId: b.company.id } } satisfies Prisma.ProgramWhereInput;
    if (b.ctx.isNiceJobsOwner) {
      const postings = await db.niceJobsTemplate.findMany({ where: { ...template, publishedVersionId: { not: null } },
        select: { publishedVersion: { select: { configuration: true } } } });
      const linked = new Set<string>();
      for (const posting of postings) {
        const configuration = posting.publishedVersion?.configuration ?? null;
        const programme = opportunityProfile(configuration)?.programme;
        if (programme) linked.add(programme.id);
        for (const role of storedConfiguration(configuration)?.posting?.roles ?? []) role.programmeIds?.forEach(id => linked.add(id));
      }
      const programmes = await db.program.findMany({
        where: { ...active, OR: [{ productId: b.product.id }, { id: { in: [...linked] } }, { admissionTrackerParticipants: { some: {} } }] },
        select: programmeLabel, orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return { owner: true, programmes, visible: { programme: programmeScope } satisfies Prisma.NiceJobsTrackerParticipantWhereInput };
    }
    const [accepted, assignments] = await Promise.all([
      db.niceJobsApplication.findMany({
        where: { candidateId: b.personId, companyId: b.company.id, status: "OFFER_ACCEPTED",
          offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
          area: { division: { status: "ACTIVE", parentId: b.company.id }, version: { template } } },
        select: { versionId: true, divisionId: true, postingRoleId: true, area: { select: { version: { select: { templateId: true } } } } },
      }),
      db.niceJobsAssignment.findMany({ where: { profile: { personId: b.personId, companyId: b.company.id }, version: { template } },
        include: employee.assignmentInclude }),
    ]);
    const jobs: Job[] = [];
    const excludedAreas = new Set<string>();
    const assigned = new Set(assignments.map(row => areaKey(row.versionId, row.divisionId)));
    const acceptedRoles = new Map<string, Job[]>();
    for (const row of accepted) {
      const key = areaKey(row.versionId, row.divisionId);
      const job = { templateId: row.area.version.templateId, divisionId: row.divisionId, roleId: row.postingRoleId, activePlacement: false };
      if (!assigned.has(key)) jobs.push(job);
      acceptedRoles.set(key, [...acceptedRoles.get(key) ?? [], job]);
    }
    for (const row of assignments) {
      const roles = acceptedRoles.get(areaKey(row.versionId, row.divisionId));
      try {
        await employee.active(db, b, row);
      } catch (error) {
        if (error instanceof AccessError) {
          excludedAreas.add(areaKey(row.version.templateId, row.divisionId));
          continue;
        }
        throw error;
      }
      if (roles) jobs.push(...roles.map(role => ({ ...role, activePlacement: true })));
      else {
        const originalRoles = storedConfiguration(row.version.configuration)?.posting?.roles;
        jobs.push({ templateId: row.version.templateId, divisionId: row.divisionId,
          activePlacement: true, roleId: originalRoles?.length === 1 ? originalRoles[0].id : null });
      }
    }
    const shared = new Set<string>();
    const linked = new Set(await matchingProgrammeIds(db, b, excludedAreas));
    const postings = jobs.length ? await db.niceJobsTemplate.findMany({ where: { ...template, id: { in: jobs.map(job => job.templateId) } },
      select: { id: true, publishedVersion: { select: { configuration: true, publishedAt: true, areas: { select: { divisionId: true } } } } } }) : [];
    for (const posting of postings) {
      const version = posting.publishedVersion;
      if (!version?.publishedAt) continue;
      const held = jobs.filter(job => job.templateId === posting.id && version.areas.some(area => area.divisionId === job.divisionId));
      if (!held.length) continue;
      const programme = opportunityProfile(version.configuration)?.programme;
      if (programme) {
        linked.add(programme.id);
        if (held.some(job => job.activePlacement)) shared.add(programme.id);
      }
      for (const role of storedConfiguration(version.configuration)?.posting?.roles ?? []) {
        const holders = held.filter(job => job.roleId === role.id);
        if (holders.length) role.programmeIds?.forEach(id => linked.add(id));
        if (holders.some(job => job.activePlacement)) role.programmeIds?.forEach(id => shared.add(id));
      }
    }
    const programmes = await db.program.findMany({ where: { ...active, id: { in: [...linked] } },
      select: programmeLabel, orderBy: [{ name: "asc" }, { id: "asc" }] });
    const teamProgrammes = programmes.filter(programme => shared.has(programme.id)).map(programme => programme.id);
    const visible: Prisma.NiceJobsTrackerParticipantWhereInput = {
      programme: programmeScope, OR: [{ ownerId: userId }, { programmeId: { in: teamProgrammes } }],
    };
    return { owner: false, programmes, visible };
  }

  async function read(userId: string, filters: { programmeId?: string; after?: string; editId?: string } = {}) {
    return readTransaction(client, async db => {
      const access = await requirePortalAccess(db, userId, "jobs");
      const programmeScope = { companyOrganizationId: access.companyId };
      const { programmes, visible, owner } = await programmeAccess(db, userId);
      const [previousProgrammes, rows, editing] = await Promise.all([
        db.program.findMany({ where: { ...programmeScope, admissionTrackerParticipants: { some: visible } },
          select: programmeLabel, orderBy: [{ name: "asc" }, { id: "asc" }] }),
        db.niceJobsTrackerParticipant.findMany({ where: { ...visible, ...(filters.programmeId && { programmeId: filters.programmeId }),
          ...(filters.after && { id: { lt: filters.after } }) }, take: 21, orderBy: { id: "desc" },
          select: { id: true, name: true, status: true, programme: { select: programmeLabel } } }),
        filters.editId ? db.niceJobsTrackerParticipant.findFirst({ where: { ...visible, id: filters.editId },
          select: { id: true, ownerId: true, name: true, phone: true, email: true, notes: true, status: true, revision: true, programme: { select: programmeLabel } } }) : null,
      ]);
      return { owner, programmes, previousProgrammes, rows: rows.slice(0, 20), after: rows.length > 20 ? rows[19].id : null, editing };
    });
  }

  async function save(userId: string, raw: unknown) {
    const parsed = command.safeParse(raw);
    if (!parsed.success) throw new NiceJobsError("Check the learner’s name, programme, status and contact details.");
    const input = parsed.data;
    const write = () => client.$transaction(async db => {
      const access = await requirePortalAccess(db, userId, "jobs");
      const { programmes, visible, owner } = await programmeAccess(db, userId);
      const values = { name: input.name, phone: input.phone, email: input.email, notes: input.notes, status: input.status, programmeId: input.programmeId };
      const current = input.intent === "update" ? await db.niceJobsTrackerParticipant.findFirst({
        where: { ...visible, id: input.id }, select: { ownerId: true, programmeId: true },
      }) : null;
      if (input.intent === "update" && !current) throw new NiceJobsError("This admission record is unavailable.");
      const available = new Set(programmes.map(p => p.id));
      if (!available.has(input.programmeId) || (current && !available.has(current.programmeId)))
        throw new NiceJobsError("Choose a programme available in your Admission Tracker.");
      if (current && !owner && current.ownerId !== userId && current.programmeId !== input.programmeId)
        throw new NiceJobsError("A shared admission must stay in its assigned programme.");
      if (input.intent === "update") {
        const changed = await db.niceJobsTrackerParticipant.updateMany({ where: { ...visible, id: input.id, revision: input.revision },
          data: { ...values, revision: { increment: 1 } } });
        if (!changed.count) throw new NiceJobsError("This admission was updated elsewhere. Reopen the record to see the latest details.");
        await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: access.ctx.user?.personId,
          organizationId: access.divisionId, action: "nicejobs.admission.updated", entityType: "NiceJobsTrackerParticipant",
          entityId: input.id, result: "SUCCESS", metadata: { programmeId: input.programmeId, revision: input.revision + 1 } }) });
        return input.id;
      }
      await db.niceJobsTrackerParticipant.createMany({ data: { ...values, ownerId: userId, requestId: input.requestId }, skipDuplicates: true });
      const row = await db.niceJobsTrackerParticipant.findUniqueOrThrow({ where: { ownerId_requestId: { ownerId: userId, requestId: input.requestId } }, select: { id: true } });
      return row.id;
    }, { timeout: 30_000, isolationLevel: "Serializable" });
    try { return await write(); }
    catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "P2034")) throw error;
      return write();
    }
  }
  return { read, save };
}

export const trackerParticipants = createTrackerParticipants();
