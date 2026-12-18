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
import { programmeAccessPolicy, matchedParticipantScope, matchingDivisionAccess } from "./automatic-offer-policy";
import { journeyProfile } from "./journey-profile";
import { opportunityProfile } from "./opportunity-configuration";
import { storedConfiguration } from "./programme-checklist";
import { NiceJobsError } from "./input";

import { createFinanceService } from "./finance";
import { assignmentPostingRole } from "./job-bonus";
import { toMinor } from "./money";
import { validJobBonusAmount } from "@client/lib/posting-terms";

const id = z.string().trim().min(1).max(120);
const confirmation = z.object({
  id, assignmentId: id, revision: z.number().int().nonnegative(),
  admissionReference: z.string().trim().regex(/^[a-z0-9][a-z0-9./_-]{0,99}$/i).transform(value => value.toUpperCase()),
  amountINR: z.string().trim().refine(validJobBonusAmount),
}).strict();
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

  const finance = createFinanceService(client);
  async function creditOptions(db: Prisma.TransactionClient, ownerId: string, programmeId: string) {
    const worker = await employee.boundary(db, ownerId);
    const assignments = await db.niceJobsAssignment.findMany({ where: { status: "ACTIVE", lifecycle: "ACTIVE",
      profile: { personId: worker.personId, companyId: worker.company.id },
      version: { template: { productId: worker.product.id, companyId: worker.company.id } } }, include: employee.assignmentInclude });
    const options = [];
    for (const assignment of assignments) {
      try { await employee.active(db, worker, assignment); }
      catch (error) { if (error instanceof AccessError) continue; throw error; }
      // Jobs with payment-qualified admission policies already use the verified finance admission flow.
      if (opportunityProfile(assignment.version.configuration)?.capacity) continue;
      const posting = await assignmentPostingRole(db, assignment.id);
      if (posting?.role.programmeIds?.includes(programmeId)) options.push({
        id: assignment.id, title: posting.role.title, person: assignment.profile.person.displayName,
        incentive: posting.role.incentive, amountINR: posting.role.admissionIncentiveINR ?? null,
      });
    }
    return options;
  }

  async function confirm(userId: string, raw: unknown) {
    const input = confirmation.safeParse(raw);
    if (!input.success) throw new NiceJobsError("Choose the participant’s role, enter the admission reference and a positive INR amount.");
    const { id, assignmentId, admissionReference, revision, amountINR } = input.data;
    const write = () => client.$transaction(async db => {
      const b = await requirePortalAccess(db, userId, "jobs");
      if (!(await employee.boundary(db, userId)).ctx.isNiceJobsOwner) throw new AccessError("Administrator access required to confirm an admission.");
      const row = await db.niceJobsTrackerParticipant.findFirst({ where: { id, programme: { companyOrganizationId: b.companyId } },
        include: { programme: { select: programmeLabel }, owner: { select: { personId: true } },
          credit: { select: { reference: true, amountMinor: true, wallet: { select: { assignmentId: true } } } } } });
      if (!row || row.status !== "ENROLLED") throw new NiceJobsError("Save the admission as Enrolled before confirming it.");
      if (row.owner.personId === b.ctx.user?.personId) throw new NiceJobsError("Another administrator must confirm your admission.");
      const reference = "tracker-admission:" + b.companyId + ":" + admissionReference;
      const amountMinor = BigInt(toMinor(amountINR, "INR"));
      if (row.credit) {
        if (row.credit.reference === reference && row.credit.wallet.assignmentId === assignmentId && row.credit.amountMinor === amountMinor) return id;
        throw new NiceJobsError("This admission already has a confirmed incentive.");
      }
      if (row.revision !== revision) throw new NiceJobsError("The admission changed. Reopen it before confirming.");
      const option = (await creditOptions(db, row.ownerId, row.programmeId)).find(option => option.id === assignmentId);
      if (!option) throw new NiceJobsError("Choose an assigned role linked to this learner’s programme.");
      if (option.amountINR && BigInt(toMinor(option.amountINR, "INR")) !== amountMinor) throw new NiceJobsError("Use the confirmed admission rate from the assigned role.");
      if (await db.niceJobsWalletLedger.findUnique({ where: { reference }, select: { id: true } }))
        throw new NiceJobsError("This admission reference has already been credited.");
      const assignment = await db.niceJobsAssignment.findUniqueOrThrow({ where: { id: assignmentId }, select: { divisionId: true } });
      await db.niceJobsTrackerParticipant.update({ where: { id, revision }, data: { revision: { increment: 1 } } });
      await finance.postTrackerAdmission(db, userId, { assignmentId, divisionId: assignment.divisionId, trackerParticipantId: id,
        amountMinor, reference, description: "Confirmed admission · " + row.programme.name });
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: b.ctx.user?.personId,
        organizationId: assignment.divisionId, action: "nicejobs.admission.confirmed", entityType: "NiceJobsTrackerParticipant",
        entityId: id, result: "SUCCESS", metadata: { assignmentId, admissionReference, amountMinor: amountMinor.toString() } }) });
      return id;
    }, { timeout: 30_000, isolationLevel: "Serializable" });
    try { return await write(); }
    catch (error) {
      if (!(error instanceof Error && "code" in error && ["P2034", "P2002", "P2025"].includes(String(error.code)))) throw error;
      return write();
    }
  }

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
      const policy = programmeAccessPolicy(version);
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
          select: { id: true, name: true, status: true, credit: { select: { id: true } }, programme: { select: programmeLabel } } }),
        filters.editId ? db.niceJobsTrackerParticipant.findFirst({ where: { ...visible, id: filters.editId },
          select: { id: true, ownerId: true, name: true, phone: true, email: true, notes: true, status: true, revision: true, credit: { select: { id: true } }, programme: { select: programmeLabel } } }) : null,
      ]);
      let options: Awaited<ReturnType<typeof creditOptions>> = [];
      if (owner && editing?.status === "ENROLLED" && !editing.credit && editing.ownerId !== userId) {
        try { options = await creditOptions(db, editing.ownerId, editing.programme.id); }
        catch (error) { if (!(error instanceof AccessError)) throw error; }
      }
      return { owner, programmes, previousProgrammes, options, rows: rows.slice(0, 20), after: rows.length > 20 ? rows[19].id : null, editing };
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
        where: { ...visible, id: input.id }, select: { ownerId: true, programmeId: true, credit: { select: { id: true } } },
      }) : null;
      if (input.intent === "update" && !current) throw new NiceJobsError("This admission record is unavailable.");
      if (current?.credit) throw new NiceJobsError("Confirmed admissions are read-only.");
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
  return { read, save, confirm };
}

export const trackerParticipants = createTrackerParticipants();
