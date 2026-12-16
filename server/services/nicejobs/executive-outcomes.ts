import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { activeOrganizationMembershipWhere } from "@server/services/authorization/business-scope";
import { qualifyingAdmissions } from "./qualifying-admissions";
import { dashboardPeriod, type DashboardDates } from "./dashboard-period";
import { launchOpportunities, type LaunchOpportunityCode } from "./in-house-opportunity";
import { participantEnquiriesWhere } from "./lead-sources";
import { payoutTotals } from "./approved-payouts";
import { readEnquiryFunnel } from "./enquiry-funnel";
import { readDashboardAnalytics, type AnalyticsScope } from "./dashboard-analytics";

type Scope = AnalyticsScope & {
  companyId: string;
  productId: string;
  registrationDivisionId: string | null;
  onboardingDivisionIds: string[];
  enquiryDivisionIds: string[];
  payoutDivisionIds: string[];
  admissionDivisionIds: string[];
  assignmentDivisions: { id: string; ancestorIds: string[] }[];
  selectedAssignments: number | null;
  opportunity?: LaunchOpportunityCode;
};

const count = z.number().int().nonnegative();
const registrationCounts = z.array(z.object({
  summary: z.array(z.object({ total: count, thisMonth: count })).max(1),
  buckets: z.array(z.object({ _id: z.string(), count })),
  recentWeeks: z.array(z.object({ _id: z.string(), count })),
})).max(1);

type Period = ReturnType<typeof dashboardPeriod>;

async function registrations(db: PrismaClient, divisionId: string, asOf: Date, period: Period) {
  const weekEnd = asOf.toISOString().slice(0, 10);
  const weekStart = new Date(Date.parse(weekEnd) - 41 * 86_400_000).toISOString().slice(0, 10);
  const sixWeeks = dashboardPeriod({ from: weekStart, to: weekEnd }, asOf);
  function groupedBuckets(range: Period) {
    const boundaries = range.buckets.map(bucket => Prisma.sql`(${bucket.from}::date, ${bucket.to}::date + 1)`);
    return Prisma.sql`(SELECT coalesce(jsonb_agg(jsonb_build_object('_id', start_day, 'count', n)), '[]')
      FROM (SELECT b.start_day, count(*) AS n FROM first_registration f
        JOIN (VALUES ${Prisma.join(boundaries)}) b(start_day, end_day)
          ON (f.first_at AT TIME ZONE 'UTC') >= b.start_day AND (f.first_at AT TIME ZONE 'UTC') < b.end_day GROUP BY b.start_day) counts)`;
  }
  const rows = await db.$queryRaw`
    WITH first_registration AS (
      SELECT "entityId" AS user_id, min("createdAt") AS first_at FROM "AuditEvent"
      WHERE "organizationId" = ${divisionId} AND action = 'nicejobs.applicant.registered'
        AND "entityType" = 'User' AND result = 'SUCCESS' AND "entityId" IS NOT NULL AND "createdAt" <= ${asOf}
      GROUP BY "entityId"
    )
    SELECT (SELECT jsonb_build_array(jsonb_build_object('total', count(u.id), 'thisMonth',
              count(*) FILTER (WHERE f.first_at >= ${new Date(period.monthStart)})))
            FROM first_registration f LEFT JOIN "User" u ON u.id = f.user_id AND u.status <> 'ARCHIVED') AS summary,
           ${groupedBuckets(period)} AS buckets, ${groupedBuckets(sixWeeks)} AS "recentWeeks"`;
  const result = registrationCounts.parse(rows)[0];
  function series(range: Period, records: { _id: string; count: number }[] = []) {
    const counts = new Map(records.map(bucket => [bucket._id, bucket.count]));
    return range.buckets.map(bucket => ({ ...bucket, count: counts.get(bucket.from) ?? 0 }));
  }
  const buckets = series(period, result?.buckets);
  return { ...(result?.summary[0] ?? { total: 0, thisMonth: 0 }), from: period.from, to: period.to,
    isMonthToDate: period.isMonthToDate, interval: period.interval, error: period.error,
    selectedCount: buckets.reduce((sum, bucket) => sum + bucket.count, 0), buckets, recentWeeks: series(sixWeeks, result?.recentWeeks) };
}

export function opportunityAssignments(companyId: string, productId: string, divisionIds: string[], code?: LaunchOpportunityCode) {
  return { divisionId: { in: divisionIds }, profile: { companyId }, version: { template: { companyId, productId, ...(code && { code }) } } };
}

function admissionsFor(scope: Scope, code?: LaunchOpportunityCode) {
  const assignment = opportunityAssignments(scope.companyId, scope.productId, scope.admissionDivisionIds, code);
  return { companyId: scope.companyId, referral: { companyId: scope.companyId, version: assignment.version, assignment } };
}

function countActivePeople(db: PrismaClient, scope: Scope, asOf: Date, code?: LaunchOpportunityCode) {
  // Each company has one profile per person. The membership and assignment must cover the same division.
  return db.niceJobsWorkerProfile.count({ where: {
    companyId: scope.companyId,
    OR: scope.assignmentDivisions.map(({ id, ancestorIds }) => ({
      person: { memberships: { some: activeOrganizationMembershipWhere(id, ancestorIds, asOf) } },
      assignments: { some: {
        divisionId: id, version: { template: { companyId: scope.companyId, productId: scope.productId, ...(code && { code }) } },
        status: "ACTIVE", lifecycle: "ACTIVE", activatedAt: { not: null, lte: asOf }, startDate: { not: null, lte: asOf },
        OR: [{ endDate: null }, { endDate: { gt: asOf } }],
        onboarding: { status: "READY" }, readinessReview: { kind: "READINESS", outcome: "READY" },
      } },
    })),
  } });
}

function countOnboardingCompletions(db: PrismaClient, scope: Scope, asOf: Date) {
  if (!scope.onboardingDivisionIds.length) return null;
  const divisionId = { in: scope.onboardingDivisionIds };
  const template = { companyId: scope.companyId, productId: scope.productId, ...(scope.opportunity && { code: scope.opportunity }) };
  return db.niceJobsOnboarding.count({ where: {
    completedAt: { not: null, lte: asOf },
    application: { companyId: scope.companyId, divisionId, area: { version: { template } } },
    reviews: { some: { kind: "READINESS", outcome: "READY", reviewedAt: { lte: asOf },
      event: { organizationId: divisionId, entityType: "NiceJobsOnboarding", eventType: "nicejobs.onboarding.decide_readiness",
        status: "SUCCEEDED", audit: { result: "SUCCESS" } } } },
  } });
}

async function verifiedAdmissions(db: PrismaClient, scope: Scope, asOf: Date, period: Period) {
  const buckets = period.buckets.map(bucket => ({ ...bucket, count: 0 }));
  const byCode = new Map<string, number>(launchOpportunities.map(({ code }) => [code, 0]));
  // The comparison always needs both partners. The all-opportunities card also
  // includes other templates and historical records without matching partner codes.
  const where: Prisma.NiceJobsAdmissionWhereInput = scope.opportunity
    ? { OR: launchOpportunities.map(({ code }) => admissionsFor(scope, code)) } : admissionsFor(scope);
  let eligible = 0;
  await qualifyingAdmissions(db, where, undefined, { byOpportunity(code, verifiedAt) {
    if (code && byCode.has(code)) byCode.set(code, byCode.get(code)! + 1);
    if (scope.opportunity && scope.opportunity !== code) return;
    eligible++;
    if (verifiedAt > asOf) return;
    const day = verifiedAt.toISOString().slice(0, 10);
    if (day < period.from || day > period.to) return;
    const bucket = buckets.find(bucket => day <= bucket.to);
    if (bucket) bucket.count++;
  } });
  const selectedCount = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return { eligible, byCode, trend: { from: period.from, to: period.to, interval: period.interval, error: period.error, selectedCount, buckets } };
}

export async function readExecutiveOutcomes(db: PrismaClient, scope: Scope, asOf: Date, dates: DashboardDates = {}) {
  const period = dashboardPeriod(dates, asOf);
  const mayReadAdmissions = scope.admissionDivisionIds.length > 0;
  const assignmentDivisionIds = scope.assignmentDivisions.map(division => division.id);
  const mayReadAssignments = assignmentDivisionIds.length > 0;
  const countPending = (code?: LaunchOpportunityCode) => db.niceJobsAdmission.count({
    where: { ...admissionsFor(scope, code), status: "PENDING_VERIFICATION" },
  });
  function countAssignments(code: LaunchOpportunityCode) {
    if (!mayReadAssignments) return null;
    if (code === scope.opportunity) return scope.selectedAssignments;
    return db.niceJobsAssignment.count({ where: opportunityAssignments(scope.companyId, scope.productId, assignmentDivisionIds, code) });
  }
  const partners = mayReadAssignments || mayReadAdmissions ? launchOpportunities : [];
  const funnelDivisions = scope.enquiryDivisionIds.filter(id => scope.admissionDivisionIds.includes(id));
  const [analytics, registration, onboardingCompletions, enquiriesGenerated, enquiryFunnel, approvedPayouts, activeAcrossOpportunities, pendingAll, admissions, partnerCounts] = await Promise.all([
    readDashboardAnalytics(db, scope, period, asOf),
    scope.registrationDivisionId ? registrations(db, scope.registrationDivisionId, asOf, period) : null,
    countOnboardingCompletions(db, scope, asOf),
    scope.enquiryDivisionIds.length ? db.niceJobsLead.count({ where: participantEnquiriesWhere(
      scope.companyId, scope.productId, scope.enquiryDivisionIds, asOf, scope.opportunity,
    ) }) : null,
    readEnquiryFunnel(db, { companyId: scope.companyId, productId: scope.productId, divisionIds: funnelDivisions, opportunity: scope.opportunity }, period, asOf),
    scope.payoutDivisionIds.length ? payoutTotals(db, scope, scope.payoutDivisionIds, asOf) : null,
    mayReadAssignments && !scope.opportunity ? countActivePeople(db, scope, asOf) : null,
    mayReadAdmissions && !scope.opportunity ? countPending() : null,
    mayReadAdmissions ? verifiedAdmissions(db, scope, asOf, period) : null,
    Promise.all(partners.map(async ({ code, name, role }) => {
      const [assignments, activePeople, pending] = await Promise.all([
        countAssignments(code),
        mayReadAssignments ? countActivePeople(db, scope, asOf, code) : null,
        mayReadAdmissions ? countPending(code) : null,
      ]);
      return { code, name, role, assignments, activePeople, pending };
    })),
  ]);
  const comparison = partnerCounts.map(partner => ({ ...partner, eligible: admissions?.byCode.get(partner.code) ?? null }));
  const selectedPartner = comparison.find(partner => partner.code === scope.opportunity);
  const activeParticipants = selectedPartner?.activePeople ?? activeAcrossOpportunities;
  const pending = selectedPartner?.pending ?? pendingAll;
  return { analytics, registration, onboardingCompletions, enquiriesGenerated, enquiryFunnel, approvedPayouts, activeParticipants, pending, eligible: admissions?.eligible ?? null, admissionTrend: admissions?.trend ?? null, comparison };
}
