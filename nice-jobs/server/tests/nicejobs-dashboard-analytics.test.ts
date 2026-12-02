import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { analyticsReportRows, readDashboardAnalytics, type AnalyticsScope } from "@server/services/nicejobs/dashboard-analytics";
import { dashboardPeriod } from "@server/services/nicejobs/dashboard-period";

const asOf = new Date("2026-12-03T12:00:00Z");
const period = dashboardPeriod({ from: "2026-12-01", to: "2026-12-02" }, asOf);
const scope: AnalyticsScope = { companyId: "company", productId: "jobs", opportunity: "JOB-001", onboardingDivisionIds: [] };
const asDb = (value: unknown) => value as Prisma.TransactionClient;
const date = (day: number, hour = 9) => new Date(Date.UTC(2026, 11, day, hour));

describe("additional executive analytics", () => {
  it("suppresses all measures without a source grant", async () => {
    const data = await readDashboardAnalytics(asDb({}), scope, period, asOf);
    expect(data).toMatchObject({ mission: null, eligibility: null, liability: null });
    expect(analyticsReportRows(data, scope.opportunity, asOf)).toEqual([]);
  });

  it("separates mission work from completions, deduplicates people, and keeps today's KPI outside historical dates", async () => {
    const enrollment = { application: { candidateId: "worker" } };
    const progress = vi.fn().mockResolvedValue([
      { id: "first", startedAt: date(1), completedAt: date(2), status: "APPROVED", onboarding: enrollment },
      { id: "next", startedAt: date(3), completedAt: null, status: "PENDING", onboarding: enrollment },
    ]);
    const submission = vi.fn().mockResolvedValue([
      { id: "own", actorPersonId: "worker", submittedAt: date(1), progress: { onboarding: enrollment } },
      { id: "other", actorPersonId: "reviewer", submittedAt: date(2), progress: { onboarding: enrollment } },
      { id: "future", actorPersonId: "later", submittedAt: date(3, 16), progress: { onboarding: { application: { candidateId: "later" } } } },
    ]);
    const db = asDb({ niceJobsTrainingProgress: { findMany: progress }, niceJobsTrainingSubmission: { findMany: submission } });
    const result = await readDashboardAnalytics(db, { ...scope, onboardingDivisionIds: ["career"] }, period, asOf);
    expect(result.mission?.todayParticipants).toBe(1);
    expect(result.mission?.buckets.map(b => [b.participants, b.completions])).toEqual([[1, 0], [0, 1]]);
    expect(progress.mock.calls[0][0].where.onboarding.application).toEqual({ companyId: "company", divisionId: { in: ["career"] }, area: { version: { template: { companyId: "company", productId: "jobs", code: "JOB-001" } } } });
  });

  it("carries opening balances and exact, separately denominated movements into each period", async () => {
    const aggregateRaw = vi.fn().mockResolvedValue([
      { currency: "INR", bucket: -1, amountMinor: "9007199254740993" },
      { currency: "INR", bucket: 1, amountMinor: "-100" }, { currency: "JPY", bucket: 0, amountMinor: "15" },
    ]);
    const result = await readDashboardAnalytics(asDb({ $queryRaw: aggregateRaw }), { ...scope, liabilityDivisionIds: ["finance"] }, period, asOf);
    expect(result.liability?.map(s => s.buckets.map(b => b.amountMinor))).toEqual([["9007199254740993", "9007199254740893"], ["15", "15"]]);
    expect(aggregateRaw.mock.calls[0].slice(1).flatMap(part => part?.values ?? [])).toContain("finance");
    expect(analyticsReportRows(result, scope.opportunity, asOf)[0]).toMatchObject({ opportunity: "JOB-001", unit: "INR minor units", value: "9007199254740993" });
  });

  it("distinguishes an unavailable next-opportunity rule from zero and counts only people meeting the published prerequisite", async () => {
    const versions = vi.fn().mockResolvedValue([]);
    const people = vi.fn().mockResolvedValue([{ id: "one", personId: "ready", assignments: [] }, { id: "two", personId: "learning", assignments: [] }]);
    const ready = vi.fn().mockResolvedValue([]);
    const db = asDb({ niceJobsVersion: { findMany: versions }, niceJobsWorkerProfile: { findMany: people }, niceJobsApplication: { findMany: ready } });
    const allowed = { ...scope, eligibilityDivisionIds: ["training"] };
    expect((await readDashboardAnalytics(db, allowed, period, asOf)).eligibility?.targets).toEqual([]);
    const opportunity = {
      legalEmployer: { organizationId: "company", label: "Company", legalName: "Company", status: "CONFIRMED", evidence: "review" },
      divisionLabel: "Career", divisionStatus: "CONFIRMED", employmentType: "EMPLOYEE", eligibility: "Published",
      compensation: { status: "PENDING" }, incentives: { status: "PENDING" }, location: { status: "PENDING" }, workArrangement: "REMOTE",
      reportingManager: { personId: null, roleLabel: null }, journey: { title: "Next opportunity", order: 30,
        prerequisite: { sourceCode: "JOB-001", requireReadiness: true, verifiedAdmissions: 0 } },
    };
    versions.mockResolvedValue([{ configuration: JSON.stringify({ opportunity }), template: { code: "JOB-DCM" } }]);
    expect((await readDashboardAnalytics(db, allowed, period, asOf)).eligibility).toEqual({ targets: ["JOB-DCM"], count: 0 });
    ready.mockResolvedValue([{ candidateId: "ready" }]);
    expect((await readDashboardAnalytics(db, allowed, period, asOf)).eligibility?.count).toBe(1);
    expect(ready.mock.calls[0][0].where).toMatchObject({ divisionId: { in: ["training"] }, companyId: "company", onboarding: { completedAt: { lte: asOf } } });
    expect((await readDashboardAnalytics(db, { ...allowed, opportunity: "JOB-DCM" }, period, asOf)).eligibility?.targets).toEqual([]);
  });
});
