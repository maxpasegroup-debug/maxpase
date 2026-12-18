import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { readTransaction } from "@server/models/read-transaction";
import { validJobBonusAmount } from "@client/lib/posting-terms";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { applicationService } from "./applications";
import { canStudyRole } from "@client/lib/job-level-requirement";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";
import { jobTerms } from "./level-leads";
import { toMinor } from "./money";
import { monthWindow } from "./overview-progress";
import type { AdminJobScope } from "./advisor-training";
import { dayMs } from "./lesson-progress";

const decision = z.object({ jobKey: z.string().min(1).max(256), id: z.uuid(), revision: z.number().int().nonnegative(), action: z.enum(["verify", "return"]),
  reference: z.string().trim().toUpperCase().max(100), note: z.string().trim().max(500) });
const milestone = z.object({ jobKey: z.string().min(1).max(256), days: z.number().int().min(1).max(3650),
  admissions: z.number().int().min(1).max(1000000), amount: z.string().refine(validJobBonusAmount) });
type Scope = { companyId: string; personId: string; jobKey: string };
type Rule = { days: number; admissions: number; createdAt: Date };
export function milestoneProgress(rule: Rule, firstLead: Date, submitted: Date[], now = new Date()) {
  // A newly announced offer gives existing participants the full window too.
  const start = new Date(Math.max(+firstLead, +rule.createdAt));
  const end = new Date(+start + rule.days * dayMs);
  const count = submitted.filter(date => date >= start && date < end).length;
  return { count, start, end, eligible: count >= rule.admissions, expired: now >= end };
}
async function awardBonuses(db: Prisma.TransactionClient, scope: Scope, divisionId: string) {
  const rules = await db.niceJobsJobMilestone.findMany({ where: { companyId: scope.companyId, jobKey: scope.jobKey, divisionId, active: true } });
  if (!rules.length) return;
  const first = await db.niceJobsLevelLead.findFirstOrThrow({ where: scope, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  for (const rule of rules) {
    const { start, end } = milestoneProgress(rule, first.createdAt, []);
    const count = await db.niceJobsLevelLead.count({ where: { ...scope, admissionStatus: "VERIFIED", submittedAt: { gte: start, lt: end } } });
    if (count >= rule.admissions) await db.niceJobsJobBonusAward.createMany({ data: [{
      personId: scope.personId, milestoneId: rule.id, amountPaise: rule.amountPaise,
    }], skipDuplicates: true });
  }
}

export function createLevelAdmissions(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  async function admin(db: Prisma.TransactionClient, userId: string) {
    const b = await employee.boundary(db, userId);
    if (!b.ctx.isNiceJobsOwner) throw new AccessError("Administrator access required to confirm admissions.");
    return b;
  }
  async function reviewQueue(userId: string, job: AdminJobScope, after?: string, status = "REQUESTED", search = "") {
    return readTransaction(client, async db => {
      const b = await admin(db, userId);
      const scope = { companyId: b.company.id, jobKey: job.jobKey, divisionId: { in: job.divisionIds } };
      const admissionStatus = status === "VERIFIED" || status === "RETURNED" ? status : "REQUESTED";
      const match = { contains: search.trim().slice(0, 120), mode: "insensitive" as const };
      const where: Prisma.NiceJobsLevelLeadWhereInput = { ...scope, personId: { not: b.personId }, admissionStatus,
        ...(match.contains && { OR: [{ name: match }, { phone: { contains: match.contains.replace(/[ ()-]/g, "") || match.contains } },
          { admissionRef: match }, { person: { displayName: match } }] }) };
      const totals = await db.niceJobsLevelLead.aggregate({ where, _count: true, _sum: { incentivePaise: true } });
      const rows = await db.niceJobsLevelLead.findMany({
        where, include: { person: { select: { displayName: true } } },
        orderBy: admissionStatus === "REQUESTED" ? [{ submittedAt: "asc" }, { id: "asc" }] : [{ reviewedAt: "desc" }, { id: "desc" }],
        take: 21, ...(z.uuid().safeParse(after).success && { cursor: { id: after }, skip: 1 }),
      });
      return { count: totals._count, verifiedAmount: admissionStatus === "VERIFIED" ? totals._sum.incentivePaise ?? 0n : null,
        admissionStatus, rows: rows.slice(0, 20), next: rows.length > 20 ? rows[19].id : undefined };
    });
  }
  async function milestones(userId: string, job: AdminJobScope) {
    return readTransaction(client, async db => {
      const b = await admin(db, userId);
      const rules = await db.niceJobsJobMilestone.findMany({
        where: { companyId: b.company.id, jobKey: job.jobKey, divisionId: { in: job.divisionIds } },
        orderBy: [{ days: "asc" }, { admissions: "asc" }],
      });
      const awards = await db.niceJobsJobBonusAward.groupBy({
        by: ["milestoneId"], where: { milestoneId: { in: rules.map(rule => rule.id) } },
        _count: true, _sum: { amountPaise: true },
      });
      const byRule = new Map(awards.map(award => [award.milestoneId, award]));
      return rules.map(rule => {
        const result = byRule.get(rule.id);
        return { ...rule, awardsCount: result?._count ?? 0, awardedAmount: result?._sum.amountPaise ?? 0n };
      });
    });
  }
  async function decide(userId: string, raw: unknown) {
    const data = decision.parse(raw);
    const verify = data.action === "verify";
    if (verify && !/^[A-Z0-9][A-Z0-9._/-]{1,99}$/.test(data.reference)) throw new NiceJobsError("Enter the official admission reference.");
    if (!verify && !data.note) throw new NiceJobsError("Explain what the participant needs to correct.");
    try {
      await client.$transaction(async db => {
        const b = await admin(db, userId);
        const where = { id: data.id, jobKey: data.jobKey, revision: data.revision, companyId: b.company.id, admissionStatus: "REQUESTED" };
        const row = await db.niceJobsLevelLead.findFirst({ where });
        if (!row?.divisionId || row.personId === b.personId) throw new AccessError("This admission is unavailable for independent review.");
        // Serialize award decisions for the same participant, including simultaneous reviews.
        await db.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${row.personId} FOR UPDATE`;
        const result = await db.niceJobsLevelLead.updateMany({ where, data: {
          admissionStatus: verify ? "VERIFIED" : "RETURNED", reviewedAt: new Date(), reviewerId: userId, reviewNote: data.note || null,
          admissionRef: verify ? data.reference : null, revision: { increment: 1 },
        } });
        if (!result.count) throw new NiceJobsError("This admission has already been reviewed.");
        if (verify) await awardBonuses(db, { companyId: row.companyId, jobKey: row.jobKey, personId: row.personId }, row.divisionId);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new NiceJobsError("This admission reference has already been verified.");
      throw error;
    }
  }

  async function configure(userId: string, raw: unknown) {
    const input = milestone.parse(raw);
    await client.$transaction(async db => {
      const b = await admin(db, userId);
      const terms = await jobTerms(db, b.company.id, input.jobKey);
      await db.niceJobsJobMilestone.create({ data: { companyId: b.company.id, divisionId: terms.divisionId, jobKey: input.jobKey,
        days: input.days, admissions: input.admissions, amountPaise: BigInt(toMinor(input.amount, "INR")), authorId: userId } });
    });
  }

  async function totals(userId: string, month: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const scope = { companyId: b.company.id, personId: b.personId };
      const period = monthWindow(month, b.reportingTimezone);
      const verified = await db.niceJobsLevelLead.aggregate({
        where: { ...scope, admissionStatus: "VERIFIED", reviewedAt: period }, _sum: { incentivePaise: true }, _count: true,
      });
      const awards = await db.niceJobsJobBonusAward.aggregate({ where: {
        personId: scope.personId, milestone: { companyId: scope.companyId }, awardedAt: period }, _sum: { amountPaise: true } });
      return { admissions: verified._count, amount: (verified._sum.incentivePaise ?? 0n) + (awards._sum.amountPaise ?? 0n) };
    });
  }

  async function earnings(userId: string, month: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const scope = { companyId: b.company.id, personId: b.personId };
      const period = monthWindow(month, b.reportingTimezone);
      const now = new Date();
      const historical = period.lt <= now;
      const asOf = historical ? new Date(+period.lt - 1) : now;
      const leads = await db.niceJobsLevelLead.findMany({ where: { ...scope, createdAt: { lte: asOf } }, orderBy: { createdAt: "asc" },
        select: { jobKey: true, jobTitle: true, createdAt: true, submittedAt: true, reviewedAt: true, admissionStatus: true, incentivePaise: true } });
      const plan = await applicationService.internal.studyPlan(db, b);
      const available = new Map<string, { title: string; incentive: string; rate?: string }>();
      for (const job of plan.records) {
        if (job.disclosure?.journey?.prerequisite && !plan.eligibility.get(job.id)?.eligible) continue;
        const roles = job.roles?.length ? job.roles.filter(canStudyRole).map(role => ({
          key: journeyJobKey(job.code, role.id), title: role.title, incentive: role.incentive, rate: role.admissionIncentiveINR,
        })) : [{ key: job.code, title: job.title, incentive: "" }];
        for (const role of roles) {
          const study = plan.studies.get(role.key);
          if (study && !study.blockedBy) available.set(role.key, role);
        }
      }
      const keys = [...new Set([...(historical ? [] : available.keys()), ...leads.map(row => row.jobKey)])];
      const rules = await db.niceJobsJobMilestone.findMany({ where: { companyId: b.company.id, jobKey: { in: keys }, createdAt: { lte: asOf } },
        include: { awards: { where: { personId: b.personId, awardedAt: { lte: asOf } } } }, orderBy: { days: "asc" } });
      const jobs = keys.map(jobKey => {
        const contacts = leads.filter(row => row.jobKey === jobKey);
        const terms = available.get(jobKey);
        const verified = contacts.filter(row => row.admissionStatus === "VERIFIED" && row.reviewedAt && row.reviewedAt <= asOf);
        const credited = verified.filter(row => row.reviewedAt && row.reviewedAt >= period.gte && row.reviewedAt < period.lt);
        const incentives = credited.reduce((sum, row) => sum + (row.incentivePaise ?? 0n), 0n);
        const milestones = rules.filter(rule => rule.jobKey === jobKey && (rule.active || rule.awards.length)).map(rule => ({
          started: contacts.length > 0, ...milestoneProgress(rule, contacts[0]?.createdAt ?? asOf, verified.flatMap(row => row.submittedAt ? [row.submittedAt] : []), asOf),
          id: rule.id, target: rule.admissions, days: rule.days, amount: rule.amountPaise, award: rule.awards[0],
        }));
        const bonus = milestones.reduce((sum, item) => sum + (item.award && item.award.awardedAt >= period.gte &&
          item.award.awardedAt < period.lt ? item.award.amountPaise : 0n), 0n);
        const recordedTitle = contacts.find(row => row.jobTitle)?.jobTitle;
        return { jobKey, title: (historical ? recordedTitle : terms?.title) ?? recordedTitle ?? terms?.title ?? jobKey,
          incentive: historical ? undefined : terms?.incentive, rate: !historical && terms?.rate ? BigInt(toMinor(terms.rate, "INR")) : null,
          accessible: !!terms, pending: historical ? null : contacts.filter(row => row.admissionStatus === "REQUESTED").length,
          count: credited.length, incentives, bonus, milestones };
      });
      return { jobs, admissions: jobs.reduce((n, job) => n + job.count, 0),
        amount: jobs.reduce((total, job) => total + job.incentives + job.bonus, 0n) };
    });
  }
  return { reviewQueue, milestones, decide, configure, earnings, totals };
}
export const levelAdmissions = createLevelAdmissions();
