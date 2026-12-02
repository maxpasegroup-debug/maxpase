import {effectiveTarget} from "./monthly-target-history";
import { type Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { requirePortalAccess } from "@server/services/portals/policy";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { candidateDisclosure } from "./applications";
import { configuredTrainingPlan } from "./training-programme";
import { incentivePolicy } from "./finance-input";
import { launchRoleCodes } from "./in-house-opportunity";
import { chooseMentorAction } from "./daily-mentor";
import { journeyProfile, studyFocus } from "./journey-profile";
import { NiceJobsError } from "./input";

type Policy = z.infer<typeof incentivePolicy>;
type Rule = Extract<Policy["rule"], { type: "ADMISSION_BONUS" | "MARGINAL_MILESTONE" }>;

// Sum rounded marginal rates by tier. Percentage rounding repeats every 100 tiers.
function totalFor(rule: Rule, rounding: Policy["rounding"], count: number) {
  const n = BigInt(count);
  if (rule.type === "ADMISSION_BONUS") return n * BigInt(rule.perAdmissionMinor) + BigInt(Math.floor(count / rule.milestoneEvery)) * BigInt(rule.milestoneBonusMinor);
  const base = BigInt(rule.baseRateMinor);
  const increment = rule.increment.kind === "FIXED" ? BigInt(rule.increment.amountMinor) * 100n : base * BigInt(rule.increment.percent);
  const offset = rounding === "CEILING" ? 99n : rounding === "HALF_UP" ? 50n : 0n;
  const tierCount = Math.min(Math.floor(count / rule.milestoneSize), (rule.maxTier ?? Infinity) - 1);
  const cycles = BigInt(Math.floor(tierCount / 100)), remainder = tierCount % 100;
  let steps = 0n;
  for (let i = 0; i < Math.min(tierCount, 100); i++) {
    const repeats = cycles + (i < remainder ? 1n : 0n);
    steps += repeats * ((BigInt(i) * increment + offset) / 100n) + increment * repeats * (repeats - 1n) / 2n;
  }
  const tailRate = (BigInt(tierCount) * increment + offset) / 100n;
  return n * base + BigInt(rule.milestoneSize) * steps + BigInt(count - tierCount * rule.milestoneSize) * tailRate;
}
export function admissionEstimate(target: number, policy: Pick<Policy, "rule" | "rounding" | "currency">) {
  const { rule, rounding } = policy;
  if (rule.type === "MONTHLY_CUMULATIVE" && policy.currency === "INR" && Number.isSafeInteger(target) && target>0) {
    const index = rule.totalsMinor.findIndex(total => BigInt(total)>=BigInt(target)*100n);
    return index < 0 ? null : { admissions:index+1, estimateMinor:rule.totalsMinor[index] };
  }
  if (policy.currency !== "INR" || !Number.isSafeInteger(target) || target < 1 || (rule.type !== "ADMISSION_BONUS" && rule.type !== "MARGINAL_MILESTONE")) return null;
  const goal = BigInt(target) * 100n;
  let low = 1, high = 1_000_000;
  if (totalFor(rule, rounding, high) < goal) return null;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (totalFor(rule, rounding, middle) >= goal) high = middle;
    else low = middle + 1;
  }
  return { admissions: low, estimateMinor: totalFor(rule, rounding, low).toString() };
}

export function createInitialEarningPlan(client: PrismaClient = prisma, now = () => new Date()) {
  async function eligible(db: Prisma.TransactionClient, userId: string, companyId: string, personId: string, reference?: string) {
    return db.niceJobsApplication.findMany({
      where: { companyId, candidateId: personId, creatorUserId: userId, status: "OFFER_ACCEPTED", ...(reference ? { reference } : {}),
        offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
        area: { version: { status: "PUBLISHED", publishedAt: { not: null }, template: { status: "PUBLISHED", visibility: "PUBLIC", companyId, code: { in: launchRoleCodes }, product: { slug: "nice-jobs" } } } } },
      select: { id: true, reference: true, divisionId: true, versionId: true, area: { select: { division: { select: { name: true } }, version: { select: { title: true, configuration: true, template: { select: { code: true } } } } } },
        onboarding: { select: { id: true, status: true, assignment: { select: { id: true, status: true, lifecycle: true } } } } },
      orderBy: { createdAt: "desc" }
    });
  }
  async function choices(userId: string) {
    return client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const rows = await eligible(db, userId, scope.companyId, scope.ctx.user!.personId!);
      return rows.sort((a, b) => a.area.version.template.code.localeCompare(b.area.version.template.code)).map(row => ({
        reference: row.reference, title: row.area.version.title, division: row.area.division.name, disclosure: candidateDisclosure(row.area.version.configuration)
      }));
    }, { timeout: 30000 });
  }
  async function plan(userId: string, reference: string, start = false, chosenFocus?: string) {
    z.uuid().parse(reference);
    const focus = studyFocus.optional().parse(chosenFocus);
    const output = await client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs"), personId = scope.ctx.user!.personId!;
      const [row] = await eligible(db, userId, scope.companyId, personId, reference);
      if (!row) throw new AccessError("Choose one of your accepted opportunities.");
      const person = await db.person.findUniqueOrThrow({ where: { id: personId }, select: { metadata: true } });
      const metadata = JSON.parse(person.metadata ?? "{}");
      const saved = journeyProfile(person.metadata);

      const target = effectiveTarget(metadata,now());
      if (!saved.preferences || target===null || !Number.isSafeInteger(target) || target < 1) throw new NiceJobsError("Save your monthly goal and available time first.");
      const clock = now(), { minutes, reason } = saved.preferences;
      if (saved.plan?.reference === reference && start && saved.plan.target === target && saved.plan.minutes === minutes && saved.plan.reason === reason) return saved.plan;
      const versions = await db.niceJobsIncentiveVersion.findMany({
        where: { status: "PUBLISHED", publishedAt: { not: null }, reviewedAt: { not: null }, effectiveAt: { lte: clock },
          OR: [{ expiresAt: null }, { expiresAt: { gt: clock } }], policy: { companyId: scope.companyId, divisionId: row.divisionId, jobVersionId: row.versionId } },
        select: { definition: true, currency: true, number: true, policy: { select: { name: true } } }, orderBy: [{ effectiveAt: "desc" }, { number: "desc" }], take: 1
      });
      const version = versions[0];
      let config: Policy | undefined;
      if (version) {
        try { config = incentivePolicy.safeParse(JSON.parse(version.definition)).data; }
        catch { /* An unreadable published policy cannot support an estimate. */ }
      }
      const policy = config?.currency === version?.currency && config?.divisionId === row.divisionId && config.jobVersionId === row.versionId ? config : null;
      const estimate = policy && admissionEstimate(target, policy);
      const assignment = row.onboarding?.assignment;
      const leadPermission = assignment?.status === "ACTIVE" && assignment.lifecycle === "ACTIVE" && (await scope.ctx.decide("nicejobs.lead.self.read", { organizationId: row.divisionId })).allowed;
      const leads = leadPermission ? await db.niceJobsLead.findMany({ where: { currentWorkerAssignmentId: assignment!.id }, select: { source: true }, distinct: ["source"] }) : [];
      const completed = row.onboarding ? await db.niceJobsTrainingProgress.count({ where: { onboardingId: row.onboarding.id, completedAt: { not: null }, status: { in: ["APPROVED", "COMPLETED"] } } }) : 0;
      const activities = [
        completed ? "Resume your next unlocked lesson and review your latest feedback." : "Begin the approved orientation and practise the first assigned skill.",
        "Practise the approved script and submit the requested evidence for review.",
        leads.length ? "Follow up with assigned leads from " + leads.map(l => l.source.toLowerCase().replaceAll("_", " ")).join(", ") + " and report each outcome." : "Practise with approved simulations. Begin outreach when an authorized lead is assigned.",
        "Review verified outcomes with your mentor, record improvements and agree on the next month’s plan."
      ];
      const curriculum = configuredTrainingPlan(row.area.version.configuration).ojt;
      const tasks = curriculum?.stages.flatMap(stage => stage.activities).filter(activity => activity.title) ?? [];
      const daily = Array.from({ length: 30 }, (_, index) => {
        const day = index + 1;
        const activity = tasks.find(task => task.dayNumber === day);
        return { day, title: activity?.title ?? activities[day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : 3], minutes: Math.min(minutes, activity?.practiceMinutes ?? minutes) };
      });
      const result = { focus: focus ?? (completed ? studyFocus.options[1] : studyFocus.options[0]), daily, reference, title: row.area.version.title + " · " + row.area.division.name, target, minutes, reason,
        policy: policy ? version.policy.name + " · v" + version.number : null, admissions: estimate?.admissions ?? null, estimateMinor: estimate?.estimateMinor ?? null,
        milestones: [7, 14, 21, 30].map((day, index) => ({ day, activity: activities[index], admissions: estimate ? Math.ceil(estimate.admissions * day / 30) : null })),
        startedAt: clock.toISOString() };
      if (start) {
        const updated = await db.person.updateMany({ where: { id: personId, metadata: person.metadata }, data: { metadata: JSON.stringify({ ...metadata, niceJobsJourneyPlan: result, niceJobsOnboarding: { ...metadata.niceJobsOnboarding, initialEarningPlanCompletedAt: result.startedAt } }) } });
        if (!updated.count) throw new NiceJobsError("Your profile changed. Please reload your plan.");
        await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: personId, organizationId: row.divisionId, entityType: "NiceJobsApplication", entityId: row.id, action: "nicejobs.journey.started", result: "SUCCESS", metadata: { reference, policy: result.policy } }) });
      }
      return result;
    }, { timeout: 30000 });
    if (start) return output;
    const ordered = [output.focus ?? studyFocus.options[0], ...studyFocus.options.filter(item => item !== output.focus)];
    const selection = await chooseMentorAction(ordered.map(detail => ({ action: "train", view: "my-onboarding", detail })), {
      target: output.target, minutes: output.minutes, vision: { outcome: output.reason, reason: output.reason, dailyMinutes: output.minutes, nextStep: output.milestones[0].activity }
    }, null);
    return { ...output, focus: studyFocus.parse(selection.action.detail) };
  }
  return { choices, plan };
}
export const initialEarningPlan = createInitialEarningPlan();
