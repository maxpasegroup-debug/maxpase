import type { Prisma } from "@prisma/client";
import type { AdminReportRow } from "./admin-report";
import type { dashboardPeriod } from "./dashboard-period";
import { readLiabilityTrend } from "./incentive-liabilities";
import { launchRoleCodes, type LaunchOpportunityCode } from "./in-house-opportunity";
import { evaluateLevelRule } from "./level-eligibility";
import { opportunityProfile } from "./opportunity-configuration";
import { qualifyingAdmissions } from "./qualifying-admissions";
import { trainingPhases } from "./training-day";

type Db = Prisma.TransactionClient;
type Period = ReturnType<typeof dashboardPeriod>;
export type AnalyticsScope = {
  companyId: string; productId: string; opportunity?: LaunchOpportunityCode;
  onboardingDivisionIds: string[]; missionTaskDivisionIds?: string[]; eligibilityDivisionIds?: string[]; liabilityDivisionIds?: string[];
};

const pageSize = 100;
async function scan<T extends { id: string }>(read: (page: { cursor?: { id: string }; skip?: number; take: number; orderBy: { id: "asc" } }) => Promise<T[]>, visit: (rows: T[]) => void | Promise<void>) {
  let after: string | undefined;
  for (;;) {
    const rows = await read({ ...(after && { cursor: { id: after }, skip: 1 }), take: pageSize, orderBy: { id: "asc" } });
    if (!rows.length) return;
    await visit(rows);
    if (rows.length < pageSize) return;
    after = rows[rows.length - 1].id;
  }
}

async function missionActivity(db: Db, scope: AnalyticsScope, period: Period, asOf: Date) {
  const training = scope.onboardingDivisionIds, work = scope.missionTaskDivisionIds ?? [];
  if (!training.length && !work.length) return null;
  const today = asOf.toISOString().slice(0, 10);
  const todayPeople = new Set<string>();
  const buckets = period.buckets.map(range => ({ ...range, people: new Set<string>(), completions: 0 }));
  const template = { companyId: scope.companyId, productId: scope.productId, ...(scope.opportunity && { code: scope.opportunity }) };
  const windows = [
    { gte: new Date(period.from), lte: new Date(Math.min(asOf.getTime(), Date.parse(period.endExclusive) - 1)) },
    { gte: new Date(today), lte: asOf },
  ];
  const observe = (at: Date | null, person: string, completed = false) => {
    if (!at || at > asOf) return;
    const day = at.toISOString().slice(0, 10);
    if (day === today && !completed) todayPeople.add(person);
    const bucket = buckets.find(range => range.from <= day && day <= range.to);
    if (bucket) {
      if (completed) bucket.completions++;
      else bucket.people.add(person);
    }
  };
  if (training.length) {
    const enrollment = { application: { companyId: scope.companyId, divisionId: { in: training }, area: { version: { template } } } };
    await scan(page => db.niceJobsTrainingProgress.findMany({ ...page, where: {
      onboarding: enrollment, phase: { in: trainingPhases }, OR: windows.flatMap(time => [{ startedAt: time }, { completedAt: time }]),
    }, select: { id: true, startedAt: true, completedAt: true, status: true, onboarding: { select: { application: { select: { candidateId: true } } } } } }), rows => {
      for (const row of rows) {
        const person = row.onboarding.application.candidateId;
        observe(row.startedAt, person);
        if (["APPROVED", "COMPLETED"].includes(row.status)) observe(row.completedAt, person, true);
      }
    });
    await scan(page => db.niceJobsTrainingSubmission.findMany({ ...page, where: {
      progress: { onboarding: enrollment, phase: { in: trainingPhases } }, OR: windows.map(time => ({ submittedAt: time })),
    }, select: { id: true, submittedAt: true, actorPersonId: true, progress: { select: { onboarding: { select: { application: { select: { candidateId: true } } } } } } } }), rows => {
      for (const row of rows) if (row.actorPersonId === row.progress.onboarding.application.candidateId) observe(row.submittedAt, row.actorPersonId);
    });
  }
  if (work.length) {
    // Enforce the same task division and assignee invariants as the participant work screen.
    const where = { OR: work.map(divisionId => ({ organizationId: divisionId, niceJobsAssignment: {
      divisionId, profile: { companyId: scope.companyId }, version: { template },
    } })) };
    const fields = { id: true, organizationId: true, assigneePersonId: true, niceJobsAssignment: { select: { profile: { select: { personId: true } } } } } as const;
    await scan(page => db.task.findMany({ ...page, where: { AND: [where, { status: "COMPLETED", OR: windows.map(time => ({ completionDate: time })) }] },
      select: { ...fields, completionDate: true } }), rows => {
      for (const row of rows) if (row.assigneePersonId && row.assigneePersonId === row.niceJobsAssignment?.profile.personId) observe(row.completionDate, row.assigneePersonId, true);
    });
    await scan(page => db.operationalEvent.findMany({ ...page, where: { eventType: "nicejobs.work.task_state", entityType: "Task", status: "SUCCEEDED",
      organizationId: { in: work }, OR: windows.map(time => ({ createdAt: time })) }, select: { id: true, entityId: true, organizationId: true, createdAt: true, audit: { select: { actorPersonId: true, result: true } } } }), async rows => {
      const tasks = await db.task.findMany({ where: { ...where, id: { in: rows.map(row => row.entityId) } }, select: fields });
      const byId = new Map(tasks.map(task => [task.id, task]));
      for (const row of rows) {
        const task = byId.get(row.entityId), person = row.audit.actorPersonId;
        if (person && row.audit.result === "SUCCESS" && task?.organizationId === row.organizationId && task.assigneePersonId === person && task.niceJobsAssignment?.profile.personId === person) observe(row.createdAt, person);
      }
    });
  }
  return { todayParticipants: todayPeople.size, buckets: buckets.map(({ from, to, completions, people }) => ({ from, to, completions, participants: people.size })) };
}

async function nextOpportunity(db: Db, scope: AnalyticsScope, asOf: Date) {
  const ids = scope.eligibilityDivisionIds ?? [];
  if (!ids.length) return null;
  const divisionId = { in: ids }, base = { companyId: scope.companyId, productId: scope.productId };
  const targets = await db.niceJobsVersion.findMany({ where: { status: "PUBLISHED", publishedAt: { lte: asOf },
    publishedFor: { is: { ...base, status: "PUBLISHED", visibility: "PUBLIC", code: { in: launchRoleCodes } } }, areas: { some: { divisionId } } },
    select: { configuration: true, template: { select: { code: true } } } });
  const eligible = new Set<string>(), targetCodes: string[] = [];
  for (const target of targets) {
    const rule = opportunityProfile(target.configuration)?.journey?.prerequisite;
    if (!rule || target.template.code === rule.sourceCode || scope.opportunity && scope.opportunity !== rule.sourceCode) continue;
    targetCodes.push(target.template.code);
    const source = { ...base, code: rule.sourceCode };
    const sourceAssignment = { divisionId, version: { template: source } };
    const accepted = { companyId: scope.companyId, divisionId, status: "OFFER_ACCEPTED", area: { version: { template: { ...base, code: target.template.code } } } };
    await scan(page => db.niceJobsWorkerProfile.findMany({ ...page, where: {
      companyId: scope.companyId, assignments: { some: sourceAssignment }, person: { niceJobsApplications: { none: accepted } },
      NOT: { assignments: { some: { divisionId, version: { template: { ...base, code: target.template.code } } } } },
    }, select: { id: true, personId: true, assignments: { where: sourceAssignment, select: { referralLink: { select: { id: true } } } } } }), async people => {
      const personIds = people.map(p => p.personId);
      const readyRows = await db.niceJobsApplication.findMany({ where: { companyId: scope.companyId, divisionId, candidateId: { in: personIds },
        area: { version: { template: source } }, onboarding: { status: "READY", readinessStatus: "READY", completedAt: { lte: asOf } } }, select: { candidateId: true } });
      const ready = new Set(readyRows.map(row => row.candidateId));
      const referralOwners = new Map(people.flatMap(person => person.assignments.flatMap(assignment => assignment.referralLink ? [[assignment.referralLink.id, person.personId] as const] : [])));
      const verified = new Map<string, number>();
      if (rule.verifiedAdmissions && referralOwners.size) await qualifyingAdmissions(db, {
        companyId: scope.companyId, verifiedAt: { lte: asOf }, referralId: { in: [...referralOwners.keys()] },
        referral: { companyId: scope.companyId, version: { template: source }, assignment: { ...sourceAssignment, profile: { companyId: scope.companyId } } },
      }, undefined, (_id, _at, referralId) => {
        const person = referralOwners.get(referralId);
        if (person) verified.set(person, (verified.get(person) ?? 0) + 1);
      });
      for (const person of personIds) if (evaluateLevelRule(rule, ready.has(person), verified.get(person) ?? 0).eligible) eligible.add(person);
    });
  }
  return { count: eligible.size, targets: targetCodes.sort() };
}

export async function readDashboardAnalytics(db: Db, scope: AnalyticsScope, period: Period, asOf: Date) {
  const [mission, liability, eligibility] = await Promise.all([
    missionActivity(db, scope, period, asOf),
    readLiabilityTrend(db, { ...scope, divisionIds: scope.liabilityDivisionIds ?? [] }, period, asOf),
    nextOpportunity(db, scope, asOf),
  ]);
  return { from: period.from, to: period.to, interval: period.interval, error: period.error, mission, liability, eligibility };
}

export type DashboardAnalytics = Awaited<ReturnType<typeof readDashboardAnalytics>>;

export function analyticsReportRows(analytics: DashboardAnalytics, opportunity: string | undefined, asOf: Date): AdminReportRow[] {
  const rows: AdminReportRow[] = [], selected = opportunity ?? "All opportunities", today = asOf.toISOString().slice(0, 10);
  function add(measure: string, value: string | number, from: string, to: string, unit = "count") {
    rows.push({ group: "Workforce and finance trends", measure, opportunity: selected, value, from, to, unit });
  }
  if (analytics.mission) {
    add("Active daily mission participants", analytics.mission.todayParticipants, "", today);
    for (const b of analytics.mission.buckets) {
      add("Participants active on missions", b.participants, b.from, b.to);
      add("Mission completions", b.completions, b.from, b.to);
    }
  }
  if (analytics.eligibility?.targets.length) add("Participants eligible for next opportunity", analytics.eligibility.count, "", today);
  for (const currency of analytics.liability ?? []) for (const b of currency.buckets) add("Outstanding incentive liability", b.amountMinor, b.from, b.to, currency.currency + " minor units");
  return rows;
}
