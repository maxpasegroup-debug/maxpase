import type { PrismaClient } from "@prisma/client";
import { dashboardPayoutPermissions, payoutTotals } from "./approved-payouts";
import { opportunityAssignments } from "./executive-outcomes";
import { launchOpportunities, type LaunchOpportunityCode } from "./in-house-opportunity";
import { reportMoney, type AdminReportRow, type ReportPeriod } from "./admin-report";

type Context = {
  companyId: string; productId: string; careerId: string | null; opportunity?: LaunchOpportunityCode;
  divisions: (...permissions: string[]) => string[];
};

export async function readReportActivity(db: PrismaClient, scope: Context, period: ReportPeriod, asOf: Date) {
  const rows: AdminReportRow[] = [];
  const selected = scope.opportunity ?? "All opportunities";
  const time = { gte: new Date(period.from), lte: new Date(Math.min(Date.parse(period.to) + 86_400_000 - 1, asOf.getTime())) };
  const add = (group: string, measure: string, value: number | string, unit = "count", opportunity = selected) =>
    rows.push({ ...period, group, measure, value, unit, opportunity });
  const template = { companyId: scope.companyId, productId: scope.productId, ...(scope.opportunity && { code: scope.opportunity }) };
  const training = scope.divisions("nicejobs.onboarding.read"), leads = scope.divisions("nicejobs.lead.pool.read");
  const payouts = scope.divisions(...dashboardPayoutPermissions);
  const support = scope.careerId && scope.divisions("operations.process").includes(scope.careerId) && !scope.opportunity;
  const performance = scope.divisions("nicejobs.workspace.read", "person.read", "nicejobs.performance.read");
  const reporting = scope.divisions("nicejobs.workspace.read", "person.read", "nicejobs.report.read");
  const mentor = scope.divisions("sia.access.manage", "executive.read");
  const monthStart = period.to.slice(0, 7) + "-01";
  const previousMonth = new Date(Date.parse(monthStart) - 86_400_000).toISOString().slice(0, 7) + "-01";
  const submittedReports = (from: string, to: string) => ({ assignments: { some: {
    ...opportunityAssignments(scope.companyId, scope.productId, reporting, scope.opportunity),
    dailyReports: { some: { reportDate: { gte: from, lte: to }, submittedAt: { lte: asOf } } },
  } } });
  const previousReporters = submittedReports(previousMonth, new Date(Date.parse(monthStart) - 86_400_000).toISOString().slice(0, 10));
  const application = { companyId: scope.companyId, divisionId: { in: training }, area: { version: { template } } };
  const cohort = { application, createdAt: time };
  const applicationScope = scope.divisions("nicejobs.application.read");
  const journey = launchOpportunities.filter(item => !scope.opportunity || item.code === scope.opportunity);
  const levelMilestones = Promise.all(journey.map(async item => {
    const area = { version: { template: { ...template, code: item.code } } };
    const [submissions, started, ready] = await Promise.all([
      applicationScope.length ? db.niceJobsApplication.count({ where: { companyId: scope.companyId, area, divisionId: { in: applicationScope }, submittedAt: time } }) : null,
      training.length ? db.niceJobsOnboarding.count({ where: { application: { ...application, area }, createdAt: time } }) : null,
      training.length ? db.niceJobsOnboarding.count({ where: { application: { ...application, area }, reviews: { some: {
        kind: "READINESS", outcome: "READY", reviewedAt: time, event: { organizationId: { in: training },
          eventType: "nicejobs.onboarding.decide_readiness", entityType: "NiceJobsOnboarding", status: "SUCCEEDED", audit: { result: "SUCCESS" } },
      } } } }) : null,
    ]);
    return { code: item.code, submissions, started, ready };
  }));
  const [levels, enrolled, completed, lessons, followups, paid, casesOpened, casesResolved, performanceReviews, mentorAnswers, priorReporters, retained] = await Promise.all([
    levelMilestones, training.length ? db.niceJobsOnboarding.count({ where: cohort }) : null,
    training.length ? db.niceJobsOnboarding.count({ where: { ...cohort, completedAt: { not: null, lte: asOf },
      reviews: { some: { kind: "READINESS", outcome: "READY", reviewedAt: { lte: asOf }, event: { organizationId: { in: training },
        eventType: "nicejobs.onboarding.decide_readiness", entityType: "NiceJobsOnboarding", status: "SUCCEEDED", audit: { result: "SUCCESS" } } } },
    } }) : null,
    training.length ? db.niceJobsTrainingProgress.count({ where: { onboarding: { application }, status: { in: ["COMPLETED", "APPROVED"] }, completedAt: time } }) : null,
    leads.length ? db.niceJobsLeadFollowup.count({ where: { lead: { companyId: scope.companyId, divisionId: { in: leads } },
      workerAssignment: opportunityAssignments(scope.companyId, scope.productId, leads, scope.opportunity), status: "COMPLETED", completedAt: time } }) : null,
    payouts.length ? payoutTotals(db, scope, payouts, asOf, time) : null,
    support ? db.niceJobsSupportRequest.count({ where: { companyId: scope.companyId, createdAt: time } }) : null,
    support ? db.niceJobsSupportRequest.count({ where: { companyId: scope.companyId, status: "RESOLVED", updatedAt: time } }) : null,
    performance.length ? db.niceJobsPerformanceSnapshot.count({ where: { assignment: opportunityAssignments(scope.companyId, scope.productId, performance, scope.opportunity),
      periodEnd: time, generatedAt: { lte: asOf }, correction: null } }) : null,
    mentor.length && !scope.opportunity ? db.siaRun.count({ where: { sia: { status: "ACTIVE" }, organizationId: { in: mentor }, projectId: null, createdAt: time, status: "SUCCEEDED", OR: [
      { toolKey: "get_application_guide", conversationContext: { startsWith: "APPLICANT:" } },
      { toolKey: "get_worker_day", conversationContext: { startsWith: "WORKER:" } },
    ] } }) : null,
    reporting.length ? db.niceJobsWorkerProfile.count({ where: { companyId: scope.companyId, ...previousReporters } }) : null,
    reporting.length ? db.niceJobsWorkerProfile.count({ where: { companyId: scope.companyId, AND: [previousReporters, submittedReports(monthStart, period.to)] } }) : null,
  ]);
  for (const { code, submissions, started, ready } of levels) {
    if (submissions !== null) add("Level progression", "Opportunity applications submitted", submissions, "count", code);
    if (started !== null) add("Level progression", "Opportunity onboarding started", started, "count", code);
    if (ready !== null) add("Level progression", "Enrollments with approved readiness in period", ready, "count", code);
  }
  if (performanceReviews !== null) add("Performance", "Current performance snapshots ending in period", performanceReviews);
  if (mentorAnswers !== null) add("Mentor usage", "Successful recorded participant mentor responses", mentorAnswers);
  if (priorReporters !== null && retained !== null) {
    const retention = (measure: string, value: number | string, unit = "count") => rows.push({
      group: "Monthly retention", measure, value, unit, opportunity: selected, from: monthStart, to: period.to,
    });
    retention("People who submitted a daily report in the previous month", priorReporters);
    retention("Previous-month reporters who reported again", retained);
    if (priorReporters) retention("Daily reporter retention", (retained * 100 / priorReporters).toFixed(1), "%");
  }
  if (enrolled !== null && completed !== null) {
    add("Onboarding", "Enrollments created in period", enrolled);
    add("Onboarding", "Enrollments in cohort now approved", completed);
    if (enrolled) add("Onboarding", "Cohort completion rate", (completed * 100 / enrolled).toFixed(1), "%");
  }
  if (lessons !== null) add("Training", "Training activities completed", lessons);
  if (followups !== null) add("Counselling", "Follow-ups completed", followups);
  if (paid !== null) {
    add("Paid incentives", "Verified transfers", paid.reduce((sum, r) => sum + r._count._all, 0));
    for (const r of paid) {
      if (r._sum.amountMinor === null) continue;
      const { value, unit } = reportMoney(r._sum.amountMinor, r.currency);
      add("Paid incentives", "Transfers verified in period", value, unit);
    }
  }
  if (casesOpened !== null && casesResolved !== null) {
    add("Support", "Requests opened", casesOpened, "count", "Career Hub");
    add("Support", "Requests resolved", casesResolved, "count", "Career Hub");
  }
  return rows;
}
