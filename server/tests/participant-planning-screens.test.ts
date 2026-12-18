import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { currentEarningsMonth } from "@server/services/nicejobs/overview-progress";
import { followingCalendarMonth } from "@server/services/nicejobs/monthly-target-history";
import { OverviewProgress, ParticipantEarningPlan } from "@server/views/app/nicejobs/overview-progress";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";
import { ActivityCalendar } from "@server/views/app/nicejobs/participant-calendar";
import { createElement } from "react";
vi.mock("server-only", () => ({}));

const reads = vi.hoisted(() => ({ readMonthlyEarnings: vi.fn(), readMonthlyActivity: vi.fn(), readParticipantIncentives: vi.fn(), readWorkerTerms: vi.fn() }));
const jobEarnings = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/level-admissions", () => ({ levelAdmissions: { earnings: jobEarnings } }));
vi.mock("@server/views/app/nicejobs/earnings-summary", () => ({ EarningsSummary: () => null }));
vi.mock("@server/views/app/nicejobs/confirmed-admission-earnings", () => ({ ConfirmedAdmissionEarnings: () => null }));
vi.mock(import("@server/services/nicejobs/overview-progress"), async original => ({ ...await original(), ...reads }));
const current = currentEarningsMonth("Asia/Kolkata");
const next = followingCalendarMonth(current);
const base = "/sites/jobs/gateway";
function checkEarningsNavigation(html: string, current: string) {
  const nav = html.match(/<nav\b[^>]*aria-label="My Earnings"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect(nav.replace(/<[^>]*>/g, "")).toBe("OverviewMy Earning Plan30-Day Progress");
  for (const view of ["earnings-overview", "vision", "progress-30"]) {
    expect(nav).toContain('href="' + base + '?view=' + view + '"');
  }
  const selected = nav.match(/<a\b[^>]*aria-current="page"[^>]*>/g) ?? [];
  expect(selected).toHaveLength(1);
  expect(selected[0]).toContain('href="' + base + '?view=' + current + '"');
}
function props(view: string, query: OverviewPageProps["query"]): OverviewPageProps {
  return { base, view, realm: "jobs", userId: "participant", worker: true, query, context: {
    navigation: { status: "AVAILABLE", data: { canReadOwnWallet: true } },
    account: { target: 10000, targetCycles: [{ month: "2000-01", target: 2000 },{ month: current, target: 10000 },{ month: next, target: 15000 }],
      timezone: "UTC", planTimezone: "Asia/Kolkata", journey: { plan: null } }
  }} as unknown as OverviewPageProps;
}
beforeEach(() => {
  vi.resetAllMocks();
  jobEarnings.mockResolvedValue({ jobs: [], amount: 0n, admissions: 0 });
  reads.readMonthlyEarnings.mockResolvedValue({ earnedMinor: 0n, admissions: 0 });
  reads.readParticipantIncentives.mockResolvedValue([]);
  reads.readWorkerTerms.mockResolvedValue([]);
  reads.readMonthlyActivity.mockResolvedValue({ trainingTotal: 0, trainingDone: 0, tasksTotal: 0, tasksDone: 0 });
});
it("uses verified job earnings and the remaining goal for the next admission estimate", async () => {
  const overview = props("earnings-overview", {});
  reads.readMonthlyEarnings.mockResolvedValue({ earnedMinor: 120000n, admissions: 1 });
  jobEarnings.mockResolvedValue({ amount: 200025n, admissions: 1, jobs: [{
    jobKey: "JOB-1/advisor", title: "Advisor", count: 1, rate: 50025n, incentives: 50025n, bonus: 150000n, pending: 0, milestones: [],
  }] });
  const render = async () => {
    const stream = await renderToReadableStream(await OverviewProgress(overview));
    await stream.allReady;
    return new Response(stream).text();
  };
  const html = await render();
  expect(html).toContain("₹3,200.25");
  expect(html).toContain("₹6,799.75 to go");
  expect(html.replaceAll("<!-- -->", "")).toContain("14 more verified admissions");
  const plan = renderToStaticMarkup(await ParticipantEarningPlan(props("vision", {})));
  expect(plan).toContain("₹3,200.25");
  expect(plan).toContain("14 more at ₹500.25 per verified admission");
  jobEarnings.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failed = await render();
  expect(failed).toContain("Retry earnings");
  expect(failed).not.toContain("₹1,200");
});
it("shows actual earnings separately from the selected month’s goal and preserves its review link", async () => {
  const overview = props("earnings-overview", { month: "2000-02" });
  const render = async () => {
    const stream = await renderToReadableStream(await OverviewProgress(overview));
    await stream.allReady;
    return new Response(stream).text();
  };
  const zero = await render();
  checkEarningsNavigation(zero, "earnings-overview");
  expect(zero).toContain("₹0");
  expect(zero).toContain("₹2,000");
  expect(zero).toContain("<progress");
  expect(zero).toContain("view=monthly-review&amp;month=2000-02");
  reads.readMonthlyEarnings.mockResolvedValueOnce({ earnedMinor: null, admissions: 2 });
  const missing = await render();
  expect(missing).toContain("No wallet this month");
  expect(missing).toContain("Verified admissions</dt><dd>2</dd>");
  expect(missing).not.toContain("<progress");
  expect(missing).not.toContain("₹0");
  reads.readMonthlyEarnings.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failed = await render();
  checkEarningsNavigation(failed, "earnings-overview");
  expect(failed).toContain("Retry earnings");
  expect(failed).not.toContain("No wallet this month");
});
it("keeps a recorded zero distinct from an unopened wallet and a failed read", async () => {
  const review = props("monthly-review", { month: "2000-02" });
  const zero = renderToStaticMarkup(await OverviewProgress(review));
  expect(zero).toContain('role="progressbar"');
  expect(zero).toContain("₹2,000"); // Historical target
  expect(zero).not.toContain("₹10,000");
  reads.readMonthlyEarnings.mockResolvedValueOnce({ earnedMinor: null, admissions: 2 });
  const missing = renderToStaticMarkup(await OverviewProgress(review));
  expect(missing).not.toContain('role="progressbar"');
  expect(missing).toContain("no INR wallet");
  reads.readMonthlyEarnings.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failure = renderToStaticMarkup(await OverviewProgress(review));
  expect(failure).toContain("Retry monthly review");
  expect(failure).toContain("view=monthly-review&amp;month=2000-02");
  expect(failure).not.toContain('role="progressbar"');
});
it("schedules next month without using the current wallet or confusing the saved targets", async () => {
  const html = renderToStaticMarkup(await ParticipantEarningPlan(props("vision", { planMonth: next, editTarget: "1" })));
  expect(reads.readMonthlyEarnings).not.toHaveBeenCalled();
  expect(html).toContain("₹15,000");
  expect(html).toContain('name="targetMonth" value="' + next + '"');
  expect(html).toContain('name="mode" value="PROFILE"');
  expect(html).not.toContain('role="progressbar"');
  expect(html).toContain('view=vision&amp;planMonth=' + current);
});
it("opens the workspace goal editor with saved planning details when arriving from setup", async () => {
  const plan = props("vision", { editTarget: "setup" });
  const journey = plan.context.account.journey;
  journey.applicant = { age: 20, education: "Degree", location: "Kochi", minutes: 30, experience: "", consent: "accepted" };
  journey.ecosystemComplete = true;
  journey.preferences = { reason: "Pay for classes", minutes: 90 };
  const html = renderToStaticMarkup(await ParticipantEarningPlan(plan));
  expect(html).toContain("My Earning Plan");
  checkEarningsNavigation(html, "vision");
  expect(html).toMatch(/<details[^>]*id="plan-target"[^>]*open/);
  expect(html).toContain('name="mode" value="ONBOARDING"');
  expect(html).toContain('name="targetMonth" value="' + current + '"');
  expect(html).toMatch(/name="minutes"[^>]+value="90"/);
  expect(html).toContain("Pay for classes");
  expect(html).toContain("Review my plan");
});
it("shows the saved daily commitment in hours on My Earning Plan", async () => {
  const plan = props("vision", {});
  plan.context.account.journey.personalPlan = { version: 1, target: 10000, reason: "Pay for classes", minutes: 90, confirmedAt: "2026-12-01T00:00:00Z" };
  const html = renderToStaticMarkup(await ParticipantEarningPlan(plan));
  expect(html).toContain("1.5 hours per day · Pay for classes");
});
it("offers a retry for an unavailable policy source while retaining the selected plan", async () => {
  reads.readParticipantIncentives.mockRejectedValueOnce(new NiceJobsUnavailable());
  const html = renderToStaticMarkup(await ParticipantEarningPlan(props("vision", { planMonth: next })));
  expect(html).toContain("Incentive policies could not be loaded.");
  expect(html).toContain("view=vision&amp;planMonth=" + next);
  expect(html).not.toContain("An estimate requires a published admission policy.");
});
it("honors the selected day when retrying and keeps adjacent navigation within the 30-day window", () => {
  const calendar = (day: string) => renderToStaticMarkup(createElement(ActivityCalendar, {
    base, realm: "jobs", query: {day}, now: new Date("2027-01-02T12:00:00Z"), timezone: "UTC", entries: [], unavailable: true
  }));
  const first = calendar("2026-12-04");
  checkEarningsNavigation(first, "progress-30");
  expect(first).not.toContain("Previous day");
  expect(first).toContain("Next day");
  expect(first).toContain("view=monthly-review&amp;month=2026-12");
  expect(first).toMatch(/href="[^"]*day=2026-12-04"[^>]*>Retry activity/);
  const last = calendar("2027-01-02");
  expect(last).toContain("Previous day");
  expect(last).not.toContain("Next day");
});
