import { workforceReadPermissions } from "@client/lib/nicejobs-control-navigation";
import { managementDivisionIds } from "./management-scope";
import { dashboardPayoutPermissions } from "./approved-payouts";
import { financeAttentionPermissions, readFinanceAttention } from "./finance-attention";
import { dashboardLiabilityPermissions, readIncentiveLiabilities } from "./incentive-liabilities";
import { launchOpportunities, type LaunchOpportunityCode } from "./in-house-opportunity";
import { z } from "zod";
import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { ancestry } from "@server/services/authorization/business-scope";
import { createEmployeeService } from "./employee";
import { opportunityAssignments, readExecutiveOutcomes } from "./executive-outcomes";
import { dashboardPeriod, type DashboardDates } from "./dashboard-period";
import { readReportActivity } from "./report-activity";
import { previousReportPeriod } from "./admin-report";
import type { AgentConstraint } from "@server/services/authorization/engine";

const query = z.object({ divisionId: z.string().min(1).max(200).optional() }).strict();
const executiveFilter = z.object({ opportunity: z.preprocess(value => value === "" ? undefined : value, z.enum(launchOpportunities.map(o => o.code)).optional()) });
type Metric = { key: string; label: string; state: "AVAILABLE" | "NOT_AUTHORIZED" | "NOT_CONFIGURED"; value: number | null; href: string | null };
type Item = { id: string; kind: string; title: string; detail: string; href: string; dueAt: Date | null };

export function createWorkforceCommandCenter(client: PrismaClient = prisma, now: () => Date = () => new Date()) {
  const employee = createEmployeeService(client, now).internal;
  async function commandScope(userId: string, raw: unknown, constraint?: AgentConstraint) {
    const q = query.parse(raw), b = await employee.boundary(client, userId, constraint);
    const commandIds = b.ctx.organizationIds("nicejobs.command.read").filter(id => b.ctx.nodes.some(n => n.id === id && n.parentId === b.company.id));
    if (!commandIds.length || q.divisionId && !commandIds.includes(q.divisionId)) throw new AccessError("Workforce command scope unavailable");
    const scoped = (permission: string) => commandIds.filter(id => (!q.divisionId || q.divisionId === id) && b.ctx.organizationIds(permission).includes(id));
    return { q, b, commandIds, scoped };
  }
  async function readOverview(userId: string, { q, b, commandIds, scoped }: Awaited<ReturnType<typeof commandScope>>, opportunity?: LaunchOpportunityCode, includeRecruitment = false) {
    const metrics: Metric[] = [], items: Item[] = [], clock = now();
    async function measure(key: string, label: string, permission: string, href: string | null, count: (ids: string[]) => Promise<number>, configured?: (ids: string[]) => Promise<boolean>) {
      const ids = scoped(permission);
      if (!ids.length) { metrics.push({ key, label, state: "NOT_AUTHORIZED", value: null, href }); return; }
      if (configured && !await configured(ids)) { metrics.push({ key, label, state: "NOT_CONFIGURED", value: null, href }); return; }
      metrics.push({ key, label, state: "AVAILABLE", value: await count(ids), href });
    }
    const link = (view: string, more = "") => `/app/nicejobs?view=${view}${q.divisionId ? `&divisionId=${encodeURIComponent(q.divisionId)}` : ""}${more}`;
    const workforceIds = managementDivisionIds(b.ctx, b.company.id, q.divisionId, ...workforceReadPermissions);
    const workforceLink = (filter = "", permission?: string) => workforceIds.length && (!permission || workforceIds.every(id => b.ctx.organizationIds(permission).includes(id)))
      ? link("active-workforce", filter) : null;
    const template = { companyId: b.company.id, productId: b.product.id, ...(opportunity && { code: opportunity }) };
    // The directory accepts a single division or all its divisions. Only link
    // when those divisions fit inside the dashboard scope.
    const canLinkDirectory = workforceIds.length > 0 && workforceIds.every(id => commandIds.includes(id));
    const directoryJob = opportunity && canLinkDirectory ? await client.niceJobsTemplate.findFirst({
      where: { ...template, versions: { some: { assignments: { some: {
        divisionId: { in: workforceIds }, profile: { companyId: b.company.id, personId: { not: b.personId } },
      } } } } }, select: { id: true },
    }) : null;
    const assignmentLink = (extra = "") => opportunity && !directoryJob ? null
      : workforceLink(extra + (directoryJob ? "&jobId=" + encodeURIComponent(directoryJob.id) : ""));
    const assignments = (ids: string[]) => opportunityAssignments(b.company.id, b.product.id, ids, opportunity);
    await measure("workers", "Workers", "nicejobs.workspace.read", assignmentLink(), ids => client.niceJobsAssignment.count({ where: assignments(ids) }));
    await measure("active", "Active workers", "nicejobs.workspace.read", assignmentLink("&status=ACTIVE"), ids => client.niceJobsAssignment.count({ where: { ...assignments(ids), status: "ACTIVE", lifecycle: "ACTIVE", activatedAt: { not: null } } }));
    await measure("opportunities", "Active opportunities", "nicejobs.job.read", link("published"), ids => client.niceJobsTemplate.count({ where: { ...template, visibility: "PUBLIC", status: "PUBLISHED", publishedVersion: { is: { status: "PUBLISHED", areas: { some: { divisionId: { in: ids } } } } } } }));
    await measure("inTraining", "In training", "nicejobs.onboarding.read", link("onboarding"), ids => client.niceJobsOnboarding.count({ where: { status: { in: ["ORIENTATION", "OJT"] }, application: { companyId: b.company.id, divisionId: { in: ids }, area: { version: { template: { productId: b.product.id } } } } } }));
    await measure("ready", "Ready for activation", "nicejobs.onboarding.read", link("activation"), ids => client.niceJobsOnboarding.count({ where: { application: { companyId: b.company.id, divisionId: { in: ids } }, status: "READY", readinessStatus: "READY" } }));
    if (includeRecruitment) {
      await measure("submittedApplications", "Submitted applications", "nicejobs.application.read", link("applications", "&status=SUBMITTED"), ids => client.niceJobsApplication.count({ where: { companyId: b.company.id, divisionId: { in: ids }, area: { version: { template: { productId: b.product.id } } }, status: "SUBMITTED" } }));
      await measure("screeningApplications", "Applications in screening", "nicejobs.application.read", link("applications", "&status=SCREENING"), ids => client.niceJobsApplication.count({ where: { companyId: b.company.id, divisionId: { in: ids }, area: { version: { template: { productId: b.product.id } } }, status: "SCREENING" } }));
      await measure("recruitment", "Recruitment reviews", "nicejobs.management.review", link("applications"), ids => client.operationalRequest.count({ where: { organizationId: { in: ids }, resourceType: "NICE_JOBS_RECRUITMENT", status: "SUBMITTED" } }));
    }
    await measure("tasks", "Overdue tasks", "task.read", workforceLink("&attention=OVERDUE", "task.read"), ids => client.task.count({ where: { organizationId: { in: ids }, niceJobsAssignment: { profile: { companyId: b.company.id }, version: { template: { productId: b.product.id } } }, dueDate: { lt: clock }, status: { notIn: ["COMPLETED", "CANCELLED"] } } }));
    await measure("followups", "Overdue follow-ups", "nicejobs.lead.pool.read", link("lead-pool"), ids => client.niceJobsLeadFollowup.count({ where: { workerAssignment: { divisionId: { in: ids }, profile: { companyId: b.company.id } }, status: "SCHEDULED", scheduledAt: { lt: clock } } }), ids => client.niceJobsLeadPolicy.count({ where: { companyId: b.company.id, divisionId: { in: ids }, status: "ACTIVE" } }).then(n => n > 0));
    await measure("dueFollowups", "Due in 24 hours", "nicejobs.lead.pool.read", link("lead-pool"), ids => client.niceJobsLeadFollowup.count({ where: { workerAssignment: { divisionId: { in: ids }, profile: { companyId: b.company.id } }, status: "SCHEDULED", scheduledAt: { gte: clock, lt: new Date(clock.getTime() + 86400000) } } }), ids => client.niceJobsLeadPolicy.count({ where: { companyId: b.company.id, divisionId: { in: ids }, status: "ACTIVE" } }).then(n => n > 0));
    await measure("blockers", "Open blockers", "nicejobs.blocker.manage", workforceLink("&attention=BLOCKED", "nicejobs.blocker.manage"), ids => client.executionBlocker.count({ where: { organizationId: { in: ids }, niceJobsAssignment: { isNot: null }, status: "OPEN" } }));
    metrics.push({ key: "missingReports", label: "Missing required reports", state: "NOT_CONFIGURED", value: null, href: workforceLink() });
    await measure("attention", "Performance attention", "nicejobs.performance.read", link("performance"), ids => client.niceJobsPerformanceAttention.count({ where: { snapshot: { assignment: { divisionId: { in: ids }, profile: { companyId: b.company.id } } }, status: { not: "RESOLVED" } } }));
    await measure("pipReviews", "PIP reviews due", "nicejobs.pip.read", link("pips"), ids => client.niceJobsPip.count({ where: { assignment: { divisionId: { in: ids }, profile: { companyId: b.company.id } }, status: { notIn: ["DRAFT", "COMPLETED", "CANCELLED"] }, reviewAt: { lte: clock } } }));
    await measure("incentives", "Incentives awaiting approval", "nicejobs.finance.incentive.read", link("finance-incentives", "&status=UNDER_REVIEW"), ids => client.niceJobsIncentiveEarning.count({ where: { assignment: { divisionId: { in: ids }, profile: { companyId: b.company.id } }, status: "UNDER_REVIEW" } }), ids => client.niceJobsIncentivePolicy.count({ where: { companyId: b.company.id, divisionId: { in: ids } } }).then(n => n > 0));
    await measure("settlements", "Settlement reviews", "nicejobs.finance.settlement.read", link("finance-settlements", "&status=REVIEW"), ids => client.niceJobsSettlementPeriod.count({ where: { policy: { companyId: b.company.id, divisionId: { in: ids } }, status: "REVIEW" } }), ids => client.niceJobsIncentivePolicy.count({ where: { companyId: b.company.id, divisionId: { in: ids } } }).then(n => n > 0));
    await measure("financeExceptions", "Financial exceptions", "nicejobs.finance.reconcile", link("finance-exceptions"), ids => client.niceJobsFinanceException.count({ where: { companyId: b.company.id, divisionId: { in: ids } } }));
    await measure("automationFailures", "Failed automation", "nicejobs.automation.read", link("automation-runs"), async ids => (await client.automationRun.count({ where: { rule: { organizationId: { in: ids }, lifecycle: { not: "LEGACY" } }, status: { in: ["FAILED", "DEAD_LETTER"] } } })) + (await client.scheduledJob.count({ where: { organizationId: { in: ids }, rule: { lifecycle: { not: "LEGACY" } }, status: "FAILED" } })));
    await measure("pausedWorkflows", "Paused workflows", "nicejobs.automation.read", link("automation-workflows", "&status=PAUSED"), ids => client.automationRule.count({ where: { organizationId: { in: ids }, lifecycle: "PAUSED" } }));
    await measure("exceptions", "Operational exceptions", "nicejobs.exception.read", link("workforce-exceptions"), ids => client.niceJobsOperationalException.count({ where: { companyId: b.company.id, divisionId: { in: ids }, status: { notIn: ["RESOLVED", "DISMISSED"] } } }));
    const detailIds = scoped("nicejobs.workspace.read").filter(id => scoped("person.read").includes(id));
    const taskIds = scoped("task.read").filter(id => detailIds.includes(id));
    const upcomingTasks = taskIds.length ? await client.task.findMany({ where: { organizationId: { in: taskIds }, niceJobsAssignment: { profile: { companyId: b.company.id }, version: { template: { productId: b.product.id } } }, dueDate: { gte: clock, lt: new Date(clock.getTime() + 7 * 86400000) }, status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true, title: true, dueDate: true, niceJobsAssignmentId: true }, orderBy: [{ dueDate: "asc" }, { id: "asc" }], take: 6 }) : null;
    if (taskIds.length) for (const t of await client.task.findMany({ where: { organizationId: { in: taskIds }, niceJobsAssignment: { profile: { companyId: b.company.id }, version: { template: { productId: b.product.id } } }, dueDate: { lt: clock }, status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true, title: true, dueDate: true, niceJobsAssignmentId: true }, orderBy: [{ dueDate: "asc" }, { id: "asc" }], take: 6 })) items.push({ id: t.id, kind: "TASK", title: t.title, detail: "Overdue task", dueAt: t.dueDate, href: link("worker-detail", `&assignmentId=${encodeURIComponent(t.niceJobsAssignmentId!)}`) });
    const blockerIds = scoped("nicejobs.blocker.manage").filter(id => detailIds.includes(id));
    if (blockerIds.length) for (const r of await client.executionBlocker.findMany({ where: { organizationId: { in: blockerIds }, niceJobsAssignment: { profile: { companyId: b.company.id }, version: { template: { productId: b.product.id } } }, status: "OPEN" }, select: { id: true, reason: true, createdAt: true, niceJobsAssignmentId: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 6 })) items.push({ id: r.id, kind: "BLOCKER", title: r.reason ?? "Worker blocker", detail: "Needs review", dueAt: null, href: link("worker-detail", `&assignmentId=${encodeURIComponent(r.niceJobsAssignmentId!)}#my-blockers`) });
    const followIds = scoped("nicejobs.lead.pool.read");
    if (followIds.length) for (const f of await client.niceJobsLeadFollowup.findMany({ where: { workerAssignment: { divisionId: { in: followIds }, profile: { companyId: b.company.id } }, status: "SCHEDULED", scheduledAt: { lt: clock } }, select: { id: true, leadId: true, purpose: true, scheduledAt: true }, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], take: 6 })) items.push({ id: f.id, kind: "FOLLOWUP", title: f.purpose, detail: "Overdue follow-up", dueAt: f.scheduledAt, href: link("lead-detail", `&leadId=${encodeURIComponent(f.leadId)}`) });
    items.sort((a, c) => (a.dueAt?.getTime() ?? 0) - (c.dueAt?.getTime() ?? 0));
    const divisions = await client.organization.findMany({ where: { id: { in: commandIds }, parentId: b.company.id }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 50 });
    const applicationIds = includeRecruitment ? scoped("nicejobs.application.read") : [];
    const screening = applicationIds.length ? await client.niceJobsApplication.findMany({ where: { companyId: b.company.id, divisionId: { in: applicationIds }, status: { in: ["SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING", "SHORTLISTED", "MANAGEMENT_REVIEW"] }, area: { version: { template: { productId: b.product.id } } } }, select: { reference: true, status: true, eligibilityStatus: true, screeningStatus: true, updatedAt: true, area: { select: { version: { select: { title: true } } } } }, orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: 11 }) : null;
    const offerIds = includeRecruitment ? scoped("nicejobs.offer.issue") : [];
    const offers = offerIds.length ? await client.niceJobsOffer.findMany({ where: { status: "READY", application: { companyId: b.company.id, divisionId: { in: offerIds }, area: { version: { template: { productId: b.product.id } } } } }, select: { id: true, application: { select: { reference: true, area: { select: { version: { select: { title: true } } } } } } }, orderBy: [{ updatedAt: "asc" }, { id: "asc" }], take: 6 }) : null;
    const reviewIds = scoped("nicejobs.ojt.review");
    const training = reviewIds.length ? await client.niceJobsTrainingProgress.findMany({
      where: { status: "SUBMITTED", onboarding: { reviewerUserId: userId, application: { companyId: b.company.id, divisionId: { in: reviewIds }, area: { version: { template: { productId: b.product.id } } } } } },
      select: { id: true, phase: true, onboarding: { select: { application: { select: { reference: true } } } } },
      orderBy: [{ assignedAt: "asc" }, { id: "asc" }], take: 6,
    }) : null;
    const appealDivisions = includeRecruitment ? scoped("nicejobs.management.review").filter(id => b.ctx.organizationIds("nicejobs.application.read").includes(id)) : [];
    // The history revision is the committed decision order, including when two events share a timestamp.
    const appealRows = appealDivisions.length ? await client.$queryRaw`
      SELECT a.reference, a."applicationId", v.title
      FROM "NiceJobsApplication" a
      JOIN "NiceJobsVersion" v ON v.id = a."versionId"
      JOIN "NiceJobsTemplate" t ON t.id = v."templateId"
      JOIN LATERAL (
        SELECT h.action, h."createdAt" FROM "NiceJobsApplicationHistory" h
        WHERE h."applicationId" = a.id AND h.action IN ('APPEAL', 'ANSWER_APPEAL')
        ORDER BY h.revision DESC LIMIT 1
      ) last ON last.action = 'APPEAL'
      WHERE a."companyId" = ${b.company.id} AND a."divisionId" IN (${Prisma.join(appealDivisions)})
        AND a."candidateId" IS DISTINCT FROM ${b.personId} AND t."productId" = ${b.product.id} AND t."companyId" = ${b.company.id}
      ORDER BY last."createdAt", a.id LIMIT 10` : [];
    const appeals = z.array(z.object({ reference: z.string(), applicationId: z.string().nullish(), title: z.string() })).parse(appealRows);
    const managerQueue = {
      applications: screening?.slice(0, 5).map(a => ({ id: a.reference, title: a.area.version.title, detail: a.status.replaceAll("_", " "), href: link("applications", "&reference=" + encodeURIComponent(a.reference)) })) ?? null,
      offers: offers?.slice(0, 5).map(o => ({ id: o.id, title: o.application.area.version.title, detail: "Ready for authorized human issuance", href: link("applications", "&reference=" + encodeURIComponent(o.application.reference)) })) ?? null,
      training: training?.slice(0, 5).map(p => ({ id: p.id, title: "Training evidence", detail: p.phase.replaceAll("_", " ") + " evidence awaits your review", href: link("my-reviews", "&reference=" + encodeURIComponent(p.onboarding.application.reference)) })) ?? null,
      missedTasks: taskIds.length ? items.filter(item => item.kind === "TASK").slice(0, 5) : null,
      help: blockerIds.length ? items.filter(item => item.kind === "BLOCKER").slice(0, 5) : null,
    };
    const activityIds = scoped("audit.read");
    const activity = activityIds.length ? await client.auditEvent.findMany({ where: { organizationId: { in: activityIds }, action: { startsWith: "nicejobs." }, result: "SUCCESS" }, select: { id: true, action: true, entityType: true, createdAt: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 6 }) : null;
    const financeIds = scoped("nicejobs.finance.wallet.read");
    const monthStart = new Date(Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), 1));
    const creditRows = financeIds.length ? await client.$queryRaw<{ currency: string; total: string }[]>`
      SELECT l.currency, sum(l."amountMinor")::text AS total
      FROM "NiceJobsWalletLedger" l JOIN "NiceJobsIncentiveEarning" e ON e.id = l."earningId" AND e.eligibility = 'ELIGIBLE'
      JOIN "NiceJobsWallet" w ON w.id = l."walletId" JOIN "NiceJobsAssignment" a ON a.id = w."assignmentId"
      JOIN "NiceJobsWorkerProfile" p ON p.id = a."profileId" AND p."companyId" = ${b.company.id}
      JOIN "NiceJobsVersion" v ON v.id = a."versionId" JOIN "NiceJobsTemplate" t ON t.id = v."templateId"
        AND t."productId" = ${b.product.id} AND t."companyId" = ${b.company.id}
      WHERE a."divisionId" IN (${Prisma.join(financeIds)}) AND l.type = 'CREDIT' AND l.status = 'POSTED'
        AND l."createdAt" BETWEEN ${monthStart} AND ${clock} GROUP BY l.currency ORDER BY l.currency` : null;
    const incentiveTotals = creditRows?.map(r => ({ currency: r.currency, _sum: { amountMinor: BigInt(r.total) } })) ?? null;
    return { appeals, company: b.company.name, companyId: b.company.id, divisionId: q.divisionId ?? null, divisions, metrics, items: items.slice(0, 12), upcomingTasks, activity, incentiveTotals, managerQueue, screening: screening?.slice(0, 10).map(a => ({ reference: a.reference, title: a.area.version.title, status: a.status, eligibility: a.eligibilityStatus, screening: a.screeningStatus, updatedAt: a.updatedAt, href: link("applications", "&reference=" + encodeURIComponent(a.reference)) })) ?? null, screeningTruncated: !!screening && screening.length > 10, scheduler: "NOT_CONFIGURED" as const, payoutProvider: "NOT_CONFIGURED" as const, asOf: clock };
  }
  async function overview(userId: string, raw: unknown = {}, constraint?: AgentConstraint) {
    // The separate corporate console still manages its existing recruitment records.
    return readOverview(userId, await commandScope(userId, raw, constraint), undefined, true);
  }
  function financeQueueCounts(scope: Awaited<ReturnType<typeof commandScope>>, opportunity?: LaunchOpportunityCode) {
    const { product, company, ctx } = scope.b;
    return readFinanceAttention(client, company.id, product.id,
      kind => managementDivisionIds(ctx, company.id, scope.q.divisionId, ...financeAttentionPermissions(kind)), opportunity);
  }
  async function workQueue(userId: string, raw: unknown) {
    const scope = await commandScope(userId, raw);
    const [data, financeAttention] = await Promise.all([readOverview(userId, scope), financeQueueCounts(scope)]);
    return { data, financeAttention };
  }
  async function executiveInScope(userId: string, scope: Awaited<ReturnType<typeof commandScope>>, filters: DashboardDates & { opportunity?: unknown }, existing?: Awaited<ReturnType<typeof readOverview>>) {
    const { opportunity } = executiveFilter.parse(filters);
    const { product, company } = scope.b;
    const careerId = product.divisionId;
    const data = existing ?? await readOverview(userId, scope, opportunity);
    const financeDivisions = (...permissions: string[]) => managementDivisionIds(scope.b.ctx, company.id, scope.q.divisionId, ...permissions);
    const outcomeScope = {
      liabilityDivisionIds: financeDivisions(...dashboardLiabilityPermissions),
      missionTaskDivisionIds: financeDivisions("nicejobs.command.read", ...workforceReadPermissions, "task.read"),
      eligibilityDivisionIds: financeDivisions("nicejobs.command.read", ...workforceReadPermissions, "nicejobs.job.read", "nicejobs.onboarding.read", "nicejobs.finance.reconcile"),
      companyId: company.id,
      productId: product.id,
      // Self-registration happens in Career Hub before a person has an opportunity.
      registrationDivisionId: careerId && scope.scoped("audit.read").includes(careerId) ? careerId : null,
      onboardingDivisionIds: scope.scoped("nicejobs.onboarding.read"),
      enquiryDivisionIds: managementDivisionIds(scope.b.ctx, company.id, scope.q.divisionId, "nicejobs.command.read", "nicejobs.lead.pool.read"),
      payoutDivisionIds: managementDivisionIds(scope.b.ctx, company.id, scope.q.divisionId, ...dashboardPayoutPermissions),
      admissionDivisionIds: scope.scoped("nicejobs.finance.reconcile"),
      assignmentDivisions: scope.scoped("nicejobs.workspace.read").map(id => ({
        id, ancestorIds: ancestry(scope.b.ctx.nodes, id).map(node => node.id),
      })),
      selectedAssignments: data.metrics.find(metric => metric.key === "workers")?.value ?? null,
      opportunity,
    };
    const outcomesRead = readExecutiveOutcomes(client, outcomeScope, data.asOf, filters);
    const [outcomes, financeAttention, incentiveLiabilities] = await Promise.all([
      outcomesRead,
      financeQueueCounts(scope, opportunity),
      readIncentiveLiabilities(client, company.id, product.id, financeDivisions(...dashboardLiabilityPermissions), opportunity),
    ]);
    return { ...data, outcomes: { ...outcomes, financeAttention, incentiveLiabilities }, opportunity };
  }
  async function executiveOverview(userId: string, raw: unknown = {}, filters: DashboardDates & { opportunity?: unknown } = {}) {
    return executiveInScope(userId, await commandScope(userId, raw), filters);
  }
  async function analyticsReport(userId: string, raw: unknown, filters: DashboardDates & { opportunity?: unknown }, compare: boolean) {
    const scope = await commandScope(userId, raw);
    const { opportunity } = executiveFilter.parse(filters);
    const data = await executiveInScope(userId, scope, filters);
    const period = dashboardPeriod(filters, data.asOf);
    const previous = compare && !period.error ? previousReportPeriod(period) : null;
    const context = {
      companyId: scope.b.company.id, productId: scope.b.product.id, careerId: scope.b.product.divisionId, opportunity,
      divisions: (...permissions: string[]) => managementDivisionIds(scope.b.ctx, scope.b.company.id, scope.q.divisionId, "nicejobs.command.read", ...permissions),
    };
    const [activity, priorActivity, priorOverview] = await Promise.all([
      readReportActivity(client, context, period, data.asOf),
      previous ? readReportActivity(client, context, previous, data.asOf) : [],
      previous ? executiveInScope(userId, scope, { ...previous, opportunity }, data) : null,
    ]);
    return { data, period, previous, activity, priorActivity, priorOverview };
  }
  return { overview, workQueue, executiveOverview, analyticsReport };
}
export const workforceCommandCenter = createWorkforceCommandCenter();
