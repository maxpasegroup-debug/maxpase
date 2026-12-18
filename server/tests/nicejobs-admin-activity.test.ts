import type { PrismaClient } from "@prisma/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createWorkforceCommandCenter } from "@server/services/nicejobs/command-center";
import { DirectorDashboard } from "@client/app/app/nicejobs/director-dashboard";
import { AssignmentGauge } from "@client/app/app/nicejobs/dashboard-overview-charts";
import { WeeklyRegistrations } from "@client/app/app/nicejobs/weekly-registrations";
import { EnquiryFunnel } from "@client/app/app/nicejobs/enquiry-funnel";
import { OpportunityComparison } from "@client/app/app/nicejobs/opportunity-comparison";
import { dashboardPeriod } from "@server/services/nicejobs/dashboard-period";

vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));

const divisionIds = ["career", "training"];
vi.mock("@server/services/nicejobs/employee", () => ({
  createEmployeeService: () => ({ internal: { boundary: async (_client: unknown, userId: string) => ({
    company: { id: "company", name: "Company" },
    product: { id: "jobs", divisionId: "career" },
    ctx: {
      nodes: divisionIds.map(id => ({ id, type: "DIVISION", parentId: "company" })),
      organizationIds: (key: string) => {
        if (userId === "payout-director") {
          if (key === "nicejobs.finance.payout.read") return ["training"];
          return ["nicejobs.command.read", "nicejobs.workspace.read", "person.read"].includes(key) ? divisionIds : [];
        }
        if (userId === "wallet-director") {
          if (key === "nicejobs.finance.wallet.read") return ["training"];
          return ["nicejobs.command.read", "nicejobs.workspace.read", "person.read"].includes(key) ? divisionIds : [];
        }
        if (userId === "lead-director")
          return key === "nicejobs.command.read" ? divisionIds : key === "nicejobs.lead.pool.read" ? ["training"] : [];
        if (userId === "training-director")
          return key === "nicejobs.command.read" ? divisionIds : key === "nicejobs.onboarding.read" ? ["training"] : [];
        if (userId === "career-director") {
          if (key === "nicejobs.command.read") return ["career"];
          return ["nicejobs.workspace.read", "person.read"].includes(key) ? divisionIds : [];
        }
        return ["nicejobs.command.read", "audit.read"].includes(key) ? divisionIds : key === "nicejobs.finance.reconcile" ? ["training"] : [];
      },
    },
  }) } }),
}));

it("reports a shared busiest week and a count change when the previous week had no registrations", () => {
  const weeks = [
    { from: "2026-11-26", to: "2026-12-02", count: 4 },
    { from: "2026-12-03", to: "2026-12-09", count: 0 },
    { from: "2026-12-10", to: "2026-12-16", count: 4 },
  ];
  const renderWeeks = (data: typeof weeks) => renderToStaticMarkup(createElement(WeeklyRegistrations, { weeks: data }));
  const html = renderWeeks(weeks);
  expect(html).toContain("<dd>8</dd>");
  expect(html).toContain("Up 4</span>");
  expect(html).toContain("Joint busiest week");
  expect(html).toContain("10 – 16 Dec 2026");
  expect(html).toContain("50% of total");
  const empty = renderWeeks(weeks.map(week => ({ ...week, count: 0 })));
  expect(empty).toContain("No registrations during this period.");
  expect(empty).not.toContain("of total");
});

it("reads recent activity only for the selected division even when the administrator can audit both", async () => {
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { auditEvent: { findMany }, organization: { findMany: async () => [] }, niceJobsFinanceException: { count: async () => 0 } };
  const service = createWorkforceCommandCenter(db as unknown as PrismaClient);
  await service.overview("director", { divisionId: "career" });
  expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
    where: expect.objectContaining({ organizationId: { in: ["career"] } }),
  }));
  await service.overview("director");
  expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
    where: expect.objectContaining({ organizationId: { in: divisionIds } }),
  }));
});

it("displays zero for an authorized empty cohort and omits outcomes outside the selected division", async () => {
  const queryRaw = vi.fn().mockResolvedValue([]);
  const count = vi.fn().mockResolvedValue(3);
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { $queryRaw: queryRaw, auditEvent: { findMany }, organization: { findMany }, niceJobsAdmission: { count, findMany }, niceJobsFinanceException: { count: async () => 0 } };
  const service = createWorkforceCommandCenter(db as unknown as PrismaClient);
  const render = (data: Awaited<ReturnType<typeof service.executiveOverview>>) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [], base: "/admin", query: {}, division: "Selected division",
  }));
  const career = await service.executiveOverview("director", { divisionId: "career" });
  expect(career.outcomes).toMatchObject({ registration: { total: 0, thisMonth: 0, selectedCount: 0 }, activeParticipants: null, pending: null, eligible: null, admissionTrend: null });
  expect(count).not.toHaveBeenCalled();
  const careerHtml = render(career);
  expect(careerHtml).not.toContain("admin-workspaces-heading");
  expect(careerHtml).not.toContain("Incomplete profiles");
  expect(careerHtml).toContain("Total registered participants</small><strong>0</strong>");
  expect(careerHtml).toContain("New registrations this month</small><strong>0</strong>");
  expect(careerHtml).toContain("Registration trend");
  expect(careerHtml).toContain("Weekly registrations");
  expect(careerHtml).not.toContain("Assignment activity");
  expect(careerHtml).toContain("No registrations in this date range.");
  expect(careerHtml).not.toContain("Admissions pending verification");
  expect(careerHtml).not.toContain("Verified admissions trend");
  expect(careerHtml).not.toContain("Filter by opportunity");
  expect(careerHtml).not.toContain("Active participants");
  expect(careerHtml).not.toContain("Onboarding completions");
  expect(careerHtml).not.toContain("Enquiries generated");
  expect(careerHtml).not.toContain("Approved payouts");
  expect(career.outcomes.financeAttention).toBeNull();
  expect(careerHtml).not.toContain("Failed or pending financial operations");
  expect(careerHtml).not.toContain("Cumulative incentive liabilities");
  expect(careerHtml).not.toContain("Enquiry-to-admission funnel");
  expect(career.outcomes.comparison).toEqual([]);
  expect(careerHtml).not.toContain("Opportunity performance comparison");

  const training = await service.executiveOverview("director", { divisionId: "training" });
  expect(queryRaw).toHaveBeenCalledTimes(1);
  expect(training.outcomes).toMatchObject({ registration: null, pending: 3, eligible: 0, admissionTrend: { selectedCount: 0 } });
  const trainingHtml = render(training);
  expect(trainingHtml).not.toContain("Total registered participants");
  expect(trainingHtml).not.toContain("Registration trend");
  expect(trainingHtml).not.toContain("Weekly registrations");
  expect(trainingHtml).toContain('name="registrationFrom"');
  expect(trainingHtml).toContain("Verified admissions trend");
  expect(trainingHtml).toContain("No eligible admissions in this date range.");
  expect(trainingHtml).toContain("View eligible admission counts");
  expect(trainingHtml).not.toContain("Admissions awaiting verification");
  expect(trainingHtml).not.toContain("view=admissions");
  expect(trainingHtml).toContain("Verified eligible admissions</small><strong>0</strong>");
  expect(training.outcomes.comparison.map(p => [p.assignments, p.activePeople, p.pending, p.eligible])).toEqual([[null, null, 3, 0], [null, null, 3, 0]]);
  expect(trainingHtml).not.toMatch(/Active participants|Active Academic Advisors|Active Defence Career Mentors|People active in role/);
  expect(trainingHtml).toContain("Opportunity performance comparison");
  expect(trainingHtml).not.toContain("Opportunity assignments");
  await service.executiveOverview("director");
  expect(count).toHaveBeenLastCalledWith({ where: expect.objectContaining({
    companyId: "company", status: "PENDING_VERIFICATION", referral: expect.objectContaining({
      assignment: expect.objectContaining({ divisionId: { in: ["training"] } }),
    }),
  }) });
  await expect(service.executiveOverview("director", { divisionId: "outside" })).rejects.toThrow("scope unavailable");
});

it("round-trips custom dates and scope through the form and refresh link", async () => {
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { organization: { findMany }, auditEvent: { findMany }, $queryRaw: async () => [{
    summary: [{ total: 8, thisMonth: 1 }], buckets: [{ _id: "2024-02-29", count: 3 }], recentWeeks: [{ _id: "2024-02-28", count: 3 }],
  }] };
  const service = createWorkforceCommandCenter(db as unknown as PrismaClient, () => new Date("2024-03-05T01:00:00Z"));
  const range = { from: "2024-02-28", to: "2024-03-01" };
  const data = await service.executiveOverview("director", { divisionId: "career" }, { ...range, opportunity: "JOB-DCM" });
  expect(data.outcomes.registration?.recentWeeks.map(week => week.count)).toEqual([0, 0, 0, 0, 0, 3]);
  expect(data.outcomes.registration?.buckets.map(bucket => bucket.count)).toEqual([0, 3, 0]);
  const html = renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [], base: "/gateway", division: "Career Hub",
    query: { companyId: "company", divisionId: "career", registrationFrom: range.from, registrationTo: range.to },
  }));
  expect(html).toContain("New registrations in range</small><strong>3</strong>");
  expect(html).toContain("companyId=company&amp;divisionId=career&amp;registrationFrom=2024-02-28&amp;registrationTo=2024-03-01");
  expect(html).toContain('name="divisionId" value="career"');
  expect(html).toContain('name="opportunity" value="JOB-DCM"');
  expect(html).toContain("registrationTo=2024-03-01&amp;opportunity=JOB-DCM");
  expect(html).toContain("divisionId=career&amp;opportunity=JOB-DCM#dashboard-trends");
  expect(html).toContain("Reset to this month");
  expect(html).toContain("29 Feb 2024</th><td>3</td>");
});

it("links the incomplete profile count, including zero, to the scoped registration filter", async () => {
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { organization: { findMany }, auditEvent: { findMany }, $queryRaw: vi.fn().mockResolvedValue([]) };
  const data = await createWorkforceCommandCenter(db as unknown as PrismaClient).executiveOverview("director", { divisionId: "career" });
  const groups = [{ key: "participants", label: "Participants", entries: [{ view: "registered-participants", label: "Registered participants" }] }];
  const render = (count: number | null, navigation = groups) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: navigation, base: "/sites/jobs/gateway", division: "Career Hub", incompleteProfileCount: count,
    query: { companyId: "company", divisionId: "career", registrationFrom: "2024-01-01", opportunity: "JOB-001", cursor: "previous" },
  }));
  for (const count of [0, 32]) {
    const card = render(count).match(/<a\b[^>]*>[\s\S]*?<\/a>/g)?.find(anchor => anchor.includes("Incomplete profiles"));
    expect(card).toContain("Incomplete profiles</small><strong>" + count + "</strong>");
    expect(card).toContain('href="/sites/jobs/gateway?view=registered-participants&amp;companyId=company&amp;divisionId=career&amp;setup=incomplete"');
  }
  expect(render(null)).not.toContain("Incomplete profiles");
  expect(render(32, [])).not.toContain("Incomplete profiles");
});

it("puts the authorized work queue first and links reviewers to the scoped registration list", async () => {
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { organization: { findMany }, auditEvent: { findMany }, $queryRaw: vi.fn().mockResolvedValue([]) };
  const data = await createWorkforceCommandCenter(db as unknown as PrismaClient).executiveOverview("director", { divisionId: "career" });
  const render = (pending: number, views: string[]) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [{ key: "daily", label: "Daily work", entries: views.map(view => ({ view, label: view })) }],
    base: "/admin", query: { companyId: "company", divisionId: "career" }, division: "Career Hub",
    registrationReviews: { pending, underReview: 0 },
  }));
  const page = render(3, ["registration-review"]);
  expect(page.match(/<h2\b[^>]*>(.*?)<\/h2>/)?.[1]).toBe("Work queue");
  expect(page).toContain("Registration reviewer · 3 registrations");
  expect(page).toContain('href="/admin?view=registration-review&amp;companyId=company&amp;divisionId=career&amp;status=PENDING#application-queue"');
  expect(page).not.toMatch(/View work queue|Work queue filters/);
  expect(render(0, ["registration-review"])).toContain("Your work queue is clear.");
  expect(render(3, [])).not.toMatch(/work-queue-title|Registrations awaiting review/);
});

it("keeps old application, appeal and offer records out of the admin review queue", async () => {
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { organization: { findMany }, auditEvent: { findMany }, $queryRaw: vi.fn().mockResolvedValue([]) };
  const data = await createWorkforceCommandCenter(db as unknown as PrismaClient).executiveOverview("director", { divisionId: "career" });
  const application = { status: "SCREENING", eligibility: "ELIGIBLE", screening: "PASSED", updatedAt: new Date() } as const;
  const screening = ["Appealed role", "Other role"].map((title, index) => ({
    ...application, title, reference: "ref" + index, href: "/app/nicejobs?view=applications&reference=ref" + index,
  }));
  const html = renderToStaticMarkup(createElement(DirectorDashboard, {
    data: { ...data, screening, appeals: [{ reference: "ref0", applicationId: "NJ-123", title: "Appealed role" }],
      managerQueue: { ...data.managerQueue, offers: [{ id: "offer1", title: "Old offer", detail: "Issue", href: "/app/nicejobs?view=applications&reference=old" }] } },
    groups: [{ key: "jobs", label: "Jobs", entries: [{ view: "applications", label: "Applications" }] }],
    base: "/admin", query: { companyId: "company", divisionId: "career" }, division: "Career Hub",
  }));
  expect(html).not.toMatch(/Appealed role|Other role|Old offer|Application reviewer|Offer issuer|reference=ref[01]/);
  expect(data.metrics.some(metric => ["submittedApplications", "screeningApplications", "recruitment"].includes(metric.key))).toBe(false);
  expect(data.metrics.some(metric => metric.key === "tasks")).toBe(true);
});

it.each(["JOB-001", "JOB-DCM"])("applies %s to the referral and assignment within the admission grant", async opportunity => {
  const count = vi.fn().mockResolvedValue(1);
  const findMany = vi.fn().mockResolvedValue([]);
  const db = { organization: { findMany }, auditEvent: { findMany }, niceJobsAdmission: { count, findMany }, niceJobsFinanceException: { count: async () => 0 } };
  const service = createWorkforceCommandCenter(db as unknown as PrismaClient);
  const range = { from: "2024-02-28", to: "2024-03-01" };
  const data = await service.executiveOverview("director", { divisionId: "training" }, { ...range, opportunity });
  const version = { template: { companyId: "company", productId: "jobs", code: opportunity } };
  const scope = { companyId: "company", referral: { companyId: "company", version, assignment: {
    divisionId: { in: ["training"] }, profile: { companyId: "company" }, version,
  } } };
  expect(count).toHaveBeenCalledWith({ where: { ...scope, status: "PENDING_VERIFICATION" } });
  const scopes = ["JOB-001", "JOB-DCM"].map(code => {
    const version = { template: { companyId: "company", productId: "jobs", code } };
    return { ...scope, referral: { ...scope.referral, version, assignment: { ...scope.referral.assignment, version } } };
  });
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [{ OR: scopes }, { status: "VERIFIED" }] } }));
  expect(data.outcomes).toMatchObject({ pending: 1, eligible: 0, registration: null, admissionTrend: { ...range, selectedCount: 0 } });
  const html = renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [], base: "/gateway", division: "Training", query: {
      divisionId: "training", registrationFrom: range.from, registrationTo: range.to,
    },
  }));
  const link = html.match(/<a\b[^>]*aria-current="page"[^>]*>[^<]*<\/a>/g) ?? [];
  expect(link).toHaveLength(1);
  expect(link[0]).toContain("opportunity=" + opportunity + "#opportunity-metrics");
  expect(link[0]).toContain(opportunity === "JOB-001" ? "AIRA Startup Skool" : "Nidus Academy");
  expect(html).toContain('divisionId=training&amp;registrationFrom=2024-02-28&amp;registrationTo=2024-03-01#opportunity-metrics');
  expect(html).toContain("29 Feb 2024</th><td>0</td>");
  expect(html).toContain('href="#verified-admissions-trend"');
});

it("shows completion counts to onboarding readers for the selected division and opportunity", async () => {
  const asOf = new Date("2024-03-05T12:00:00Z");
  const count = vi.fn().mockResolvedValue(0);
  const service = createWorkforceCommandCenter({
    organization: { findMany: async () => [] }, niceJobsOnboarding: { count },
    niceJobsTrainingProgress: { findMany: async () => [] }, niceJobsTrainingSubmission: { findMany: async () => [] },
  } as unknown as PrismaClient, () => asOf);
  const data = await service.executiveOverview("training-director", {}, { opportunity: "JOB-DCM" });
  expect(count).toHaveBeenCalledWith({ where: expect.objectContaining({
    completedAt: { not: null, lte: asOf },
    application: { companyId: "company", divisionId: { in: ["training"] }, area: { version: { template: { companyId: "company", productId: "jobs", code: "JOB-DCM" } } } },
    reviews: { some: expect.objectContaining({ kind: "READINESS", outcome: "READY" }) },
  }) });
  expect(data.outcomes.onboardingCompletions).toBe(0);
  const html = renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [], base: "/gateway", division: "Training", query: {},
  }));
  expect(html).toContain("Onboarding completions</small><strong>0</strong>");
  const other = await service.executiveOverview("training-director", { divisionId: "career" });
  expect(other.outcomes.onboardingCompletions).toBeNull();
});

it("links the enquiry count to the matching Lead Pool snapshot only with access to the workspace", async () => {
  const count = vi.fn().mockResolvedValue(0), empty = async () => [];
  const asOf = new Date("2024-03-05T11:00:00Z");
  const service = createWorkforceCommandCenter({
    organization: { findMany: empty }, niceJobsLeadPolicy: { count: async () => 0 },
    niceJobsLeadFollowup: { findMany: empty }, niceJobsLead: { count },
  } as unknown as PrismaClient, () => asOf);
  const opportunity = "JOB-DCM";
  const data = await service.executiveOverview("lead-director", { divisionId: "training" }, { opportunity });
  expect(count).toHaveBeenCalledWith({ where: expect.objectContaining({
    companyId: "company", divisionId: { in: ["training"] }, createdAt: { lte: asOf },
    activities: { some: expect.objectContaining({ kind: "CREATE", workerAssignment: expect.objectContaining({
      version: { template: { companyId: "company", productId: "jobs", code: opportunity } },
    }) }) },
  }) });
  const render = (entries: { view: string; label: string }[]) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [{ key: "crm", label: "CRM", entries }], base: "/gateway", division: "Training", query: { divisionId: "training" },
  }));
  const html = render([{ view: "lead-pool", label: "Lead Pool" }]);
  expect(html).toContain("Enquiries generated</small><strong>0</strong>");
  expect(html).toContain("view=lead-pool&amp;divisionId=training&amp;enquiriesAt=2024-03-05T11%3A00%3A00.000Z&amp;opportunity=JOB-DCM");
  const enquiryLink = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)?.find(link => link.includes("enquiriesAt="));
  expect(enquiryLink).toContain("View enquiries");
  const summaryOnly = render([]);
  expect(summaryOnly).toContain("Enquiries generated</small><strong>0</strong>");
  expect(summaryOnly).not.toContain("enquiriesAt=");
  expect(summaryOnly).not.toContain("View enquiries");
  const other = await service.executiveOverview("lead-director", { divisionId: "career" });
  expect(other.outcomes.enquiriesGenerated).toBeNull();
  expect(count).toHaveBeenCalledTimes(1);
});

it("renders exact approved payout amounts in each currency and links the authorized snapshot", async () => {
  const asOf = new Date("2024-03-05T12:31:00Z");
  const groupBy = vi.fn().mockResolvedValue([
    { currency: "JPY", count: 2, total: "199" },
    { currency: "KWD", count: 3, total: "9007199254740993" },
  ]);
  const pendingPayoutCount = vi.fn().mockResolvedValue(2);
  const service = createWorkforceCommandCenter({
    organization: { findMany: async () => [] }, niceJobsAssignment: { count: async () => 0 },
    niceJobsTemplate: { findFirst: async () => null }, niceJobsWorkerProfile: { count: async () => 0 }, $queryRaw: groupBy, niceJobsPayoutIntent: { count: pendingPayoutCount },
  } as unknown as PrismaClient, () => asOf);
  const opportunity = "JOB-001";
  const data = await service.executiveOverview("payout-director", { divisionId: "training" }, { opportunity });
  const parameters = groupBy.mock.calls[0].slice(1).flatMap(part => part?.values ?? [part]);
  expect(parameters).toEqual(expect.arrayContaining([asOf, "company", "training", "jobs", opportunity]));
  const render = (overview: typeof data) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data: overview, groups: [{ key: "finance", label: "Finance", entries: [{ view: "finance-payouts", label: "Payouts" }] }],
    base: "/gateway", division: "Training", query: { divisionId: "training" },
  }));
  const html = render(data);
  const queue = html.match(/<section[^>]*aria-labelledby="work-queue-title"[^>]*>[\s\S]*?<\/section>/)?.[0];
  expect(queue).toContain("Finance team · 2 records");
  expect(queue).toContain("view=finance-payouts&amp;divisionId=training&amp;financeAttention=pending&amp;opportunity=JOB-001");
  expect(html).toContain("Approved payouts</small><strong>5</strong>");
  expect(html).toContain("JPY 199 · KWD 9007199254740.993");
  expect(html).toContain("view=finance-payouts&amp;divisionId=training&amp;approvedPayoutsAt=2024-03-05T12%3A31%3A00.000Z&amp;opportunity=JOB-001");
  expect(data.outcomes.financeAttention).toEqual({ incentives: null, adjustments: null, settlements: null, payouts: 2, exceptions: null });
  expect(html).toContain("Failed or pending financial operations</small><strong>2</strong><em>2 pending</em>");
  expect(html).toContain("view=finance-payouts&amp;divisionId=training&amp;financeAttention=pending&amp;opportunity=JOB-001");
  expect(html).not.toContain("Failed wallet reconciliations");
  expect(pendingPayoutCount).toHaveBeenCalledWith({ where: expect.objectContaining({ receipt: null, statement: expect.objectContaining({
    wallet: { assignment: { profile: { companyId: "company" }, divisionId: { in: ["training"] }, version: { template: { companyId: "company", productId: "jobs", code: opportunity } } } },
  }) }) });
  groupBy.mockResolvedValue([]);
  pendingPayoutCount.mockResolvedValue(0);
  const empty = render(await service.executiveOverview("payout-director"));
  expect(empty).toContain("Approved payouts</small><strong>0</strong>");
  expect(empty).toContain("Failed or pending financial operations</small><strong>0</strong><em>0 pending</em>");
  const career = await service.executiveOverview("payout-director", { divisionId: "career" });
  expect(career.outcomes.approvedPayouts).toBeNull();
  expect(career.outcomes.financeAttention).toBeNull();
  expect(pendingPayoutCount).toHaveBeenCalledTimes(2);
});

it("renders outstanding wallet balances separately in each currency and retains the opportunity on the wallet link", async () => {
  const queryRaw = vi.fn().mockResolvedValue([
    { currency: "JPY", amountMinor: "199" }, { currency: "KWD", amountMinor: "9007199254740993" },
  ]);
  const service = createWorkforceCommandCenter({
    organization: { findMany: async () => [] }, niceJobsAssignment: { count: async () => 0 },
    $queryRaw: (parts: TemplateStringsArray) => /width_bucket|SELECT l.currency/.test(parts.join("")) ? [] : queryRaw(),
    niceJobsWalletLedger: { groupBy: async () => [] },
    niceJobsTemplate: { findFirst: async () => null }, niceJobsWorkerProfile: { count: async () => 0 },
    niceJobsIncentiveEarning: { groupBy: async () => [] },
  } as unknown as PrismaClient);
  const read = (divisionId: string) => service.executiveOverview("wallet-director", { divisionId }, { opportunity: "JOB-DCM" });
  const render = (data: Awaited<ReturnType<typeof read>>) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [{ key: "incentives", label: "Incentives", entries: [{ view: "finance-wallets", label: "Wallets" }] }],
    base: "/gateway", division: "Training", query: { companyId: "company", divisionId: "training" },
  }));
  const html = render(await read("training"));
  expect(html).toContain("Cumulative incentive liabilities");
  expect(html).toContain("JPY 199");
  expect(html).toContain("KWD 9007199254740.993");
  expect(html).toContain("finance-wallets&amp;companyId=company&amp;divisionId=training&amp;incentiveLiabilities=1&amp;opportunity=JOB-DCM");
  queryRaw.mockResolvedValueOnce([]);
  expect(render(await read("training"))).toContain("Cumulative incentive liabilities</small><strong>0</strong>");
  expect((await read("career")).outcomes.incentiveLiabilities).toBeNull();
  expect(queryRaw).toHaveBeenCalledTimes(2);
});

it("rejects unknown and repeated opportunity codes before reading metrics", async () => {
  const service = createWorkforceCommandCenter({} as PrismaClient);
  for (const opportunity of ["unknown", ["JOB-001", "JOB-DCM"]]) {
    await expect(service.executiveOverview("director", {}, { opportunity })).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: ["opportunity"] })],
    });
  }
});

it("shows the assignment share only for a defined denominator", () => {
  const render = (active: number, total: number) => renderToStaticMarkup(createElement(AssignmentGauge, { active, total, opportunity: "All opportunities" }));
  expect(render(0, 0)).toContain("No assignments in this scope");
  expect(render(0, 0)).not.toContain("0%");
  expect(render(0, 3)).toContain("0%");
  expect(render(1, 4)).toContain("25%");
  expect(render(1, 4)).toContain("Other statuses</dt><dd>3</dd>");
});

it("distinguishes no enquiries from a zero conversion rate and counts verified enquiries against the entire cohort", () => {
  const render = (enquiries: number, recorded: number, verified: number) => renderToStaticMarkup(createElement(EnquiryFunnel, {
    funnel: { from: "2026-11-01", to: "2026-11-30", enquiries, recorded, verified }, opportunityName: "Nidus Academy",
  }));
  expect(render(0, 0, 0)).toContain("No participant enquiries");
  expect(render(0, 0, 0)).not.toContain("0%");
  expect(render(3, 2, 0)).toContain("0%");
  expect(render(4, 2, 1)).toContain("25%");
  expect(render(4, 2, 1)).toContain("Nidus Academy");
});

it("renders labelled partner columns with exact counts and a common bar scale per measure", () => {
  const markup = renderToStaticMarkup(createElement(OpportunityComparison, {
    partners: [
      { code: "JOB-001", name: "AIRA Startup Skool", role: "Academic Advisor", assignments: 4, activePeople: 3, pending: 0, eligible: 1 },
      { code: "JOB-DCM", name: "Nidus Academy", role: "Defence Career Mentor", assignments: 2, activePeople: 0, pending: 0, eligible: 5 },
    ],
    partnerHref: code => "/gateway?divisionId=career&opportunity=" + code,
  }));
  const rows = markup.match(/<tr><th scope="row">.*?<\/tr>/g) ?? [];
  const cells = rows.map(row => [...row.matchAll(/<strong>([\d,]+)<\/strong>.*?width:([\d.]+)%/g)].map(match => [Number(match[1]), Number(match[2])]));
  expect(cells).toEqual([[[4, 100], [2, 50]], [[3, 100], [0, 0]], [[0, 0], [0, 0]], [[1, 20], [5, 100]]]);
  expect(markup).toContain("divisionId=career&amp;opportunity=JOB-001#opportunity-metrics");
  expect(markup).toContain("divisionId=career&amp;opportunity=JOB-DCM#opportunity-metrics");
});

it("shows the in-range eligible count in both the chart and the table with one date filter", async () => {
  const configuration = JSON.stringify({ opportunity: {
    legalEmployer: { organizationId: "company", label: "Company", legalName: "Company", status: "CONFIRMED", evidence: "review" },
    divisionLabel: "Training", divisionStatus: "CONFIRMED", employmentType: "INDEPENDENT_PARTNER", eligibility: "Approved",
    compensation: { status: "CONFIRMED" }, incentives: { status: "CONFIRMED" }, location: { status: "CONFIRMED" },
    workArrangement: "REMOTE", reportingManager: { personId: null, roleLabel: null },
    capacity: { admissionLimit: 25, participantLimit: 10, currency: "INR", qualifyingPaymentMinor: "100", evidence: "review" },
  } });
  const payment = { eventType: "PAYMENT_RECEIVED", amountMinor: 100n, currency: "INR", externalTransactionId: "payment" };
  const referral = (code: string, assignmentCode = code) => ({
    version: { configuration, template: { code } }, assignment: { profile: { personId: "beneficiary-person" }, version: { template: { code: assignmentCode } } },
  });
  const admission = { id: "eligible", recordedByUserId: "staff", verifiedByUserId: "reviewer", verificationEvidenceReference: "evidence",
    recordedBy: { personId: "staff-person" }, verifiedBy: { personId: "reviewer-person" },
    verifiedAt: new Date("2024-02-29T00:00:00Z"), referral: referral("JOB-001"), sourceEvents: [payment] };
  const earlier = { ...admission, verifiedAt: new Date("2024-02-27T23:59:59Z") };
  const findAdmissions = vi.fn().mockResolvedValue([
    admission, { ...earlier, id: "earlier", referral: referral("JOB-DCM") },
    { ...earlier, id: "other", referral: referral("another-code") },
    { ...earlier, id: "mismatched", referral: referral("JOB-DCM", "JOB-001") },
    { ...admission, id: "self-reviewed", verifiedByUserId: "staff" },
    { ...admission, id: "another-account", verifiedBy: { personId: "staff-person" } },
    { ...admission, id: "beneficiary-reviewed", verifiedBy: { personId: "beneficiary-person" } },
    { ...admission, id: "cancelled", sourceEvents: [payment, { eventType: "ADMISSION_CANCELLED" }] },
  ]);
  const empty = async () => [];
  const service = createWorkforceCommandCenter({
    $queryRaw: empty, auditEvent: { findMany: empty }, organization: { findMany: empty },
    niceJobsAdmission: { count: async () => 0, findMany: findAdmissions }, niceJobsFinanceException: { count: async () => 0 },
  } as unknown as PrismaClient, () => new Date("2024-03-05T12:00:00Z"));
  const data = await service.executiveOverview("director", {}, { from: "2024-02-28", to: "2024-03-01" });
  expect(findAdmissions).toHaveBeenCalledTimes(1);
  expect(data.outcomes.eligible).toBe(4);
  expect(data.outcomes.comparison.map(p => [p.code, p.eligible])).toEqual([["JOB-001", 1], ["JOB-DCM", 1]]);
  expect(data.outcomes.admissionTrend?.buckets.map(bucket => bucket.count)).toEqual([0, 1, 0]);
  const html = renderToStaticMarkup(createElement(DirectorDashboard, {
    data, groups: [], base: "/gateway", division: "All divisions", query: {},
  }));
  expect(html).toContain("Registration trend");
  expect(html.match(/name="registrationFrom"/g)).toHaveLength(1);
  expect(html).toContain("Verified admissions trend");
  expect(html).toContain("1 eligible admission,");
  expect(html).toContain("29 Feb 2024</th><td>1</td>");
  expect(html).toContain("Verified eligible admissions</small><strong>4</strong>");
  const filtered = await service.executiveOverview("director", {}, { from: "2024-02-28", to: "2024-03-01", opportunity: "JOB-DCM" });
  expect(filtered.outcomes.eligible).toBe(1);
  expect(filtered.outcomes.admissionTrend?.selectedCount).toBe(0);
  expect(filtered.outcomes.comparison).toEqual(data.outcomes.comparison);
});

it("links to the partner directory only when its divisions fit inside the dashboard scope", async () => {
  const count = vi.fn().mockResolvedValue(2);
  const findFirst = vi.fn().mockResolvedValue({ id: "academic" });
  const service = createWorkforceCommandCenter({
    organization: { findMany: async () => [] }, niceJobsAssignment: { count }, niceJobsTemplate: { findFirst },
    niceJobsWorkerProfile: { count: async () => 0 },
  } as unknown as PrismaClient);
  const opportunity = "JOB-001";
  const data = await service.executiveOverview("career-director", {}, { opportunity });
  expect(data.metrics.find(row => row.key === "workers")).toMatchObject({ value: 2, href: null });
  expect(data.outcomes.comparison.map(p => [p.assignments, p.pending, p.eligible])).toEqual([[2, null, null], [2, null, null]]);
  expect(findFirst).not.toHaveBeenCalled();
  expect(count).toHaveBeenCalledWith({ where: {
    divisionId: { in: ["career"] }, profile: { companyId: "company" },
    version: { template: { companyId: "company", productId: "jobs", code: opportunity } },
  } });
  const career = await service.executiveOverview("career-director", { divisionId: "career" }, { opportunity });
  expect(career.metrics.find(row => row.key === "workers")?.href).toContain("divisionId=career&jobId=academic");
});

it("shows distinct active participants across all templates and reuses the selected partner's count", async () => {
  const countProfiles = vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(2).mockResolvedValueOnce(0);
  const service = createWorkforceCommandCenter({
    organization: { findMany: async () => [] }, niceJobsAssignment: { count: async () => 4 },
    niceJobsWorkerProfile: { count: countProfiles },
  } as unknown as PrismaClient);
  const data = await service.executiveOverview("career-director");
  expect(countProfiles).toHaveBeenCalledTimes(3);
  for (const code of [undefined, ...data.outcomes.comparison.map(partner => partner.code)]) {
    expect(countProfiles).toHaveBeenCalledWith({ where: { companyId: "company", OR: [
      expect.objectContaining({ assignments: { some: expect.objectContaining({ divisionId: "career",
        version: { template: { companyId: "company", productId: "jobs", ...(code && { code }) } },
      }) } }),
    ] } });
  }
  const render = (overview: typeof data) => renderToStaticMarkup(createElement(DirectorDashboard, {
    data: overview, groups: [], base: "/gateway", query: {}, division: "Career Hub",
  }));
  const advisor = "Active Academic Advisors</small><strong>2</strong>";
  const mentor = "Active Defence Career Mentors</small><strong>0</strong>";
  const all = render(data);
  expect(all).toContain("Active participants</small><strong>3</strong>");
  expect(all).toContain(advisor);
  expect(all).toContain(mentor);
  for (const [opportunity, value] of [["JOB-001", 2], ["JOB-DCM", 0]] as const) {
    countProfiles.mockClear().mockResolvedValueOnce(2).mockResolvedValueOnce(0);
    const selected = render(await service.executiveOverview("career-director", {}, { opportunity }));
    expect(countProfiles).toHaveBeenCalledTimes(2);
    expect(selected).toContain(`Active participants</small><strong>${value}</strong>`);
    expect(selected).toContain(opportunity === "JOB-001" ? advisor : mentor);
    expect(selected).not.toContain(opportunity === "JOB-001" ? mentor : advisor);
  }
});

it("uses inclusive UTC buckets and reports invalid filters with a month-to-date fallback", () => {
  const asOf = new Date("2024-03-05T00:01:00Z");
  for (const input of [{ from: "2024-02-30", to: "2024-03-01" }, { from: "2024-02-29" },
    { from: "2024-03-02", to: "2024-03-01" }, { from: "2024-03-01", to: "2024-03-06" }, { from: ["2024-03-01"], to: "2024-03-02" }]) {
    const period = dashboardPeriod(input, asOf);
    expect(period.error).toBeTruthy();
    expect([period.from, period.to, period.buckets.length]).toEqual(["2024-03-01", "2024-03-05", 5]);
  }
  const weeks = dashboardPeriod({ from: "2024-02-01", to: "2024-03-05" }, asOf);
  expect(weeks.interval).toBe("Weekly");
  expect(weeks.buckets.at(-1)).toEqual({ from: "2024-02-29", to: "2024-03-05" });
  const years = dashboardPeriod({ from: "1900-11-30", to: "2024-03-05" }, asOf);
  expect(years.buckets.length).toBeLessThanOrEqual(36);
  expect(years.buckets[0].from).toBe("1900-11-30");
  expect(years.buckets.at(-1)?.to).toBe("2024-03-05");
});
