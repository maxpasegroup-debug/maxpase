import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { levelLeadStages } from "@client/lib/level-leads";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { applicationService } from "./applications";
import { NiceJobsError } from "./input";
import { storedConfiguration } from "./programme-checklist";
import { toMinor } from "./money";
import { phone } from "./lead-input";
import { localDay } from "./employee";

const key = z.string().min(1).max(256);
const contact = z.object({
  jobKey: key,
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).transform(text => {
    const number = text.replace(/[ ()-]/g, "");
    return /^\d{10}$/.test(number) ? "+91" + number : number;
  }).pipe(phone),
  stage: z.enum(levelLeadStages),
  followUp: z.union([z.iso.date(), z.literal("")]),
  notes: z.string().trim().max(1000),
});
const input = z.union([
  contact.extend({ consent: z.literal(true) }).strict(),
  contact.extend({ id: z.uuid(), revision: z.number().int().nonnegative() }).strict(),
]);

// Validate the exact published role even for bookmarked pages and direct form submissions.
export async function levelOwner(db: Prisma.TransactionClient, userId: string, jobKey: string) {
  const { boundary, unlockedJob } = applicationService.internal;
  const b = await boundary(db, userId, true);
  const job = await unlockedJob(db, b, jobKey);
  if (!job) {
    // A pause in new recruitment does not close an existing participant’s active level.
    const [code, postingRoleId] = jobKey.split("/");
    const retained = journeyJobKey(code, postingRoleId) === jobKey && await db.niceJobsApplication.findFirst({
      where: { companyId: b.company.id, candidateId: b.personId, postingRoleId: postingRoleId ?? null, status: "OFFER_ACCEPTED",
        offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
        area: { division: { parentId: b.company.id, status: "ACTIVE" }, version: { template: {
          code, companyId: b.company.id, productId: b.product.id, status: { not: "ARCHIVED" },
        } } } },
      select: { id: true },
    });
    if (!retained) throw new AccessError("Unlock this level to manage its leads.");
  }
  return { scope: { companyId: b.company.id, personId: b.personId, jobKey }, job };
}

export async function jobTerms(db: Prisma.TransactionClient, companyId: string, jobKey: string) {
  const [code, roleId] = jobKey.split("/");
  const version = await db.niceJobsVersion.findFirst({ where: { publishedFor: { is: { code, companyId, status: "PUBLISHED" } } },
    select: { title: true, configuration: true, areas: { where: { division: { status: "ACTIVE" } }, select: { divisionId: true } } } });
  const roles = storedConfiguration(version?.configuration ?? null)?.posting?.roles;
  const role = roles?.find(row => row.id === roleId);
  if (!version || !version.areas.length || (roles?.length || roleId) && !role || journeyJobKey(code, roleId) !== jobKey)
    throw new NiceJobsError("This job is unavailable.");
  return { title: role?.title ?? version.title, divisionId: version.areas[0].divisionId, rate: role?.admissionIncentiveINR };
}

export const followUpWhere = { followUp: { not: null }, stage: { not: "Closed" }, admissionStatus: { in: ["NONE", "RETURNED"] } };
export function leadFilter(filter?: string, today?: Date): Prisma.NiceJobsLevelLeadWhereInput {
  if (filter === "follow-up") return followUpWhere;
  if (filter === "due" && today) return { ...followUpWhere, followUp: { lte: today } };
  if (filter === "corrections") return { admissionStatus: "RETURNED" };
  if (filter === "pending") return { admissionStatus: "REQUESTED" };
  if (filter === "admissions") return { admissionStatus: "VERIFIED" };
  return {};
}

export function createLevelLeads(client: PrismaClient = prisma) {
  async function list(userId: string, jobKey: string, search = "", after?: string, filter?: string, leadId?: string) {
    return readTransaction(client, async db => {
      const { scope } = await levelOwner(db, userId, key.parse(jobKey));
      const term = search.trim().slice(0, 120);
      const digits = term.replace(/[ ()-]/g, "");
      const account = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
      const today = new Date(localDay(new Date(), account.timezone ?? "UTC"));
      const where: Prisma.NiceJobsLevelLeadWhereInput = { ...scope, ...(leadId && { id: z.uuid().parse(leadId) }), ...leadFilter(filter, today), ...(term && { OR: [
        { name: { contains: term, mode: "insensitive" } }, { phone: { contains: digits || term } },
      ] }) };
      const [total, followUps, due, verified, pending, corrections, count, rows] = await Promise.all([
        db.niceJobsLevelLead.count({ where: scope }),
        db.niceJobsLevelLead.count({ where: { ...scope, ...followUpWhere } }),
        db.niceJobsLevelLead.count({ where: { ...scope, ...leadFilter("due", today) } }),
        db.niceJobsLevelLead.count({ where: { ...scope, admissionStatus: "VERIFIED" } }),
        db.niceJobsLevelLead.count({ where: { ...scope, admissionStatus: "REQUESTED" } }),
        db.niceJobsLevelLead.count({ where: { ...scope, admissionStatus: "RETURNED" } }),
        db.niceJobsLevelLead.count({ where }),
        db.niceJobsLevelLead.findMany({ where, orderBy: filter === "follow-up" || filter === "due" ? [{ followUp: "asc" }, { id: "asc" }] : [{ updatedAt: "desc" }, { id: "desc" }], take: 21,
          ...(after && z.uuid().safeParse(after).success && { cursor: { id: after, ...scope }, skip: 1 }),
          select: { id: true, admissionStatus: true, admissionRef: true, incentivePaise: true, source: true, reviewNote: true, reviewedAt: true, name: true, phone: true, stage: true, followUp: true, notes: true, revision: true } }),
      ]);
      return { total, followUps, due, today, verified, pending, corrections, conversion: total ? Math.round(verified * 100 / total) : 0, count, rows: rows.slice(0, 20), next: rows.length > 20 ? rows[19].id : undefined };
    });
  }

  async function save(userId: string, raw: unknown) {
    const lead = input.parse(raw);
    try {
      return await client.$transaction(async db => {
        const { scope } = await levelOwner(db, userId, lead.jobKey);
        const data = { name: lead.name, phone: lead.phone, notes: lead.notes, stage: lead.stage,
          followUp: lead.followUp && lead.stage !== "Closed" ? new Date(lead.followUp) : null };
        if ("id" in lead) {
          const result = await db.niceJobsLevelLead.updateMany({
            where: { ...scope, id: lead.id, revision: lead.revision, admissionStatus: { in: ["NONE", "RETURNED"] } }, data: { ...data, revision: { increment: 1 } },
          });
          if (!result.count) throw new NiceJobsError("This lead changed or is unavailable. Refresh the list and try again.");
        } else {
          await db.niceJobsLevelLead.create({ data: { ...scope, ...data } });
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new NiceJobsError("This phone number is already in your leads for this job.");
      throw error;
    }
  }
  async function requestAdmission(userId: string, raw: unknown) {
    const input = z.object({ id: z.uuid(), jobKey: key, revision: z.number().int().nonnegative() }).parse(raw);
    await client.$transaction(async db => {
      const { scope } = await levelOwner(db, userId, input.jobKey);
      const terms = await jobTerms(db, scope.companyId, scope.jobKey);
      const result = await db.niceJobsLevelLead.updateMany({
        where: { ...scope, id: input.id, revision: input.revision, admissionStatus: { in: ["NONE", "RETURNED"] } },
        data: { divisionId: terms.divisionId, jobTitle: terms.title, admissionStatus: "REQUESTED", submittedAt: new Date(),
          followUp: null, reviewNote: null, reviewedAt: null, reviewerId: null, revision: { increment: 1 },
          incentivePaise: terms.rate ? BigInt(toMinor(terms.rate, "INR")) : null },
      });
      if (!result.count) throw new NiceJobsError("Refresh your leads to check this admission.");
    });
  }

  async function createLink(userId: string, jobKey: string, rotate = false) {
    await client.$transaction(async db => {
      const { scope } = await levelOwner(db, userId, key.parse(jobKey));
      await jobTerms(db, scope.companyId, jobKey);
      await db.niceJobsLevelShare.upsert({ where: { companyId_personId_jobKey: scope },
        create: { ...scope, ownerId: userId }, update: rotate ? { token: crypto.randomUUID() } : {} });
    });
  }
  async function link(userId: string, jobKey: string) {
    return readTransaction(client, async db => {
      const { scope } = await levelOwner(db, userId, key.parse(jobKey));
      return db.niceJobsLevelShare.findUnique({ where: { companyId_personId_jobKey: scope }, select: { token: true } });
    });
  }
  async function resolveShare(db: Prisma.TransactionClient, token: string) {
    const share = await db.niceJobsLevelShare.findUnique({ where: { token: z.uuid().parse(token) } });
    if (!share) throw new AccessError("This referral link is unavailable.");
    const { scope } = await levelOwner(db, share.ownerId, share.jobKey);
    if (scope.companyId !== share.companyId || scope.personId !== share.personId) throw new AccessError("This referral link is unavailable.");
    const job = await jobTerms(db, share.companyId, share.jobKey);
    return { scope, job };
  }
  async function publicForm(token: string) {
    return readTransaction(client, async db => ({ title: (await resolveShare(db, token)).job.title }));
  }
  async function enquire(token: string, raw: unknown) {
    const input = contact.pick({ name: true, phone: true }).extend({ consent: z.literal(true) }).strict().parse(raw);
    await client.$transaction(async db => {
      const { scope, job } = await resolveShare(db, token);
      // Duplicate enquiries get the same receipt without overwriting the original contact.
      await db.niceJobsLevelLead.createMany({ data: [{ ...scope, divisionId: job.divisionId, jobTitle: job.title,
        name: input.name, phone: input.phone, source: "REFERRAL", notes: "" }], skipDuplicates: true });
    });
  }
  return { list, save, requestAdmission, createLink, link, publicForm, enquire };
}

export const levelLeads = createLevelLeads();
