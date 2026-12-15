import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { OnboardingWorkspace } from "@server/views/app/nicejobs/onboarding-workspace";

const reads = vi.hoisted(() => ({ navigation: vi.fn(), list: vi.fn(), detail: vi.fn(), options: vi.fn() }));
vi.mock("@server/services/nicejobs/onboarding", () => ({ onboardingService: reads }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction: vi.fn() }));
vi.mock("next/navigation", async importActual => ({
  ...await importActual<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }),
}));

function enrollment() {
  return {
    id: "row-a", reference: "enrollment-a", title: "Programme coordinator", candidate: "Training participant",
    division: "Operations", version: 3, status: "OJT", readinessStatus: "PENDING", reviewer: "Practice reviewer",
    readinessReviewer: "Readiness reviewer", attention: "REVIEW_REQUIRED", reviewQueue: 1, overdue: 0,
    pendingMilestones: 1, oldestReviewAt: new Date("2026-12-01T09:00:00Z"), paused: false,
    orientation: { completed: 2, required: 2 }, ojt: { completed: 1, required: 3 },
    configuration: { orientation: true, ojt: true, readiness: true },
  };
}
function enrollmentDetail(review = false) {
  const row = enrollment();
  const practice = {
    id: "practice", title: "Verify the event listing", phase: "OJT", status: review ? "SUBMITTED" : "PENDING",
    contentType: "TASK", attempt: review ? 1 : 0, maxAttempts: 3, actionable: !review, evidenceRequired: true,
    signals: { acknowledgement: "RECORDED", comprehension: "NOT_REQUIRED" }, timezone: "UTC",
    submissions: review ? [{ id: "attempt", attempt: 1, score: null, feedback: null, result: "SUBMITTED",
      submittedAt: new Date("2026-12-01T09:00:00Z"), evidence: { text: "Verified the published opening hours." } }] : [],
  };
  return {
    ...row, company: "Test employer", revision: 4, applicationId: "NJ-101",
    orientation: { ...row.orientation, configured: true }, ojt: { ...row.ojt, configured: true },
    nextRequirement: { id: practice.id, title: practice.title, status: practice.status },
    progress: [{ ...practice, id: "completed", title: "Read the role brief", status: "APPROVED", actionable: false, submissions: [] }, practice],
    permissions: { review, decide: false, assign: false, manage: false }, readinessReviewerAssigned: true, reviewerAssigned: true,
    today: { date: "2026-12-01", timezone: "UTC", counts: { completed: 1, pending: 1, awaitingReview: review ? 1 : 0, overdue: 0, future: 0 },
      days: { unit: "activities", completed: 1, required: 3 }, upcoming: [] },
    control: { paused: false, proposals: [] }, learning: { configured: true, elapsedDay: 2, milestones: [] },
    checks: { trainingControl: "ACTIVE", orientation: "PASS", ojt: "INCOMPLETE" }, reviews: [], dailyReports: [],
    managementReviews: [], scheduledReminders: [], programmeVersions: [], reviewerChoices: [], readinessChoices: [],
  };
}
const options = { company: { id: "org", name: "Test employer" }, divisions: [{ id: "division", name: "Operations" }],
  reviewers: [{ id: "reviewer", name: "Practice reviewer" }], versions: [{ id: "version", title: "Programme coordinator", number: 3 }] };

async function screen(view: string, extra: Record<string, string> = {}) {
  const own = view === "my-onboarding";
  return renderToStaticMarkup(await OnboardingWorkspace({
    userId: "reader", realm: "jobs", base: own ? "/sites/jobs/gateway" : "/sites/jobs/admin",
    adminViews: own ? undefined : ["onboarding", "my-reviews"],
    query: { view, ...extra },
  }));
}
describe("enrollments and assigned training reviews", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    reads.navigation.mockResolvedValue({ own: true, reviews: true, manage: true });
    reads.options.mockResolvedValue(options);
    reads.list.mockResolvedValue({ records: [enrollment()], nextCursor: "next-page" });
  });

  it("keeps the enrollment route, filter and cursor in participant record links", async () => {
    const html = await screen("my-onboarding", { section: "records", status: "OJT", cursor: "page-two" });
    expect(reads.list).toHaveBeenCalledWith("reader", true, { status: "OJT", after: "page-two" }, false);
    expect(html).toContain('name="section" value="records"');
    const record = html.match(/href="([^"]*reference=enrollment-a[^"]*)"/)?.[1];
    expect(record).toContain("section=records");
    expect(record).toContain("cursor=page-two");
    expect(record).toContain("status=OJT");
    expect(html).toContain("1 of 3 complete");
  });

  it("puts the next participant activity before other requirements and preserves the return page", async () => {
    reads.detail.mockResolvedValue(enrollmentDetail());
    const html = await screen("my-onboarding", { reference: "enrollment-a", status: "OJT", cursor: "page-two" });
    expect(html).toContain("Continue training");
    expect(html.indexOf('id="training-practice"')).toBeLessThan(html.indexOf('id="training-completed"'));
    expect(html.split('id="training-practice"')).toHaveLength(2);
    expect(html).toMatch(/href="[^"]*cursor=page-two[^"]*section=records"/);
    expect(html).toContain("Submit evidence");
    expect(html).not.toContain("Save review");
  });

  it("renders the manager queue with scoped workload, filters and record details", async () => {
    const html = await screen("onboarding", { companyId: "org", queue: "OVERDUE" });
    expect(reads.list).toHaveBeenCalledWith("reader", false, { companyId: "org", queue: "OVERDUE" }, false);
    expect(html).toContain("<h1>Job orientation &amp; practical training</h1>");
    expect(html).toContain("Overdue requirements");
    expect(html).toContain('name="reviewerUserId"');
    expect(html).toContain("Open enrollment");
    expect(html).toContain("Practice reviewer");
  });

  it("keeps the selected scope and search when switching management queues and resets pagination", async () => {
    const html = await screen("onboarding", {companyId:"org", divisionId:"division", search:"coordinator", cursor:"later", queue:"OVERDUE"});
    const link = html.match(/href="([^"]*queue=READINESS[^"]*)"/)?.[1];
    expect(link).toContain("companyId=org");
    expect(link).toContain("divisionId=division");
    expect(link).toContain("search=coordinator");
    expect(link).not.toContain("cursor=");
    expect(html).toContain('name="queue" value="OVERDUE"');
    expect(html).toContain("More filters");
  });

  it("requests assigned enrollments only and distinguishes empty from filtered results", async () => {
    reads.list.mockResolvedValue({ records: [], nextCursor: null });
    expect(await screen("my-reviews")).toContain("No assigned reviews");
    expect(reads.list).toHaveBeenCalledWith("reader", false, {}, true);
    const filtered = await screen("my-reviews", { search: "missing" });
    expect(filtered).toContain("No matching enrollments");
    expect(filtered).toContain("Clear filters");
  });

  it("places the submitted attempt, its evidence and the permitted decision together", async () => {
    reads.detail.mockResolvedValue(enrollmentDetail(true));
    const html = await screen("my-reviews", { reference: "enrollment-a", queue: "REVIEW_REQUIRED" });
    expect(reads.detail).toHaveBeenCalledWith("reader", "enrollment-a", false, undefined, expect.objectContaining({ reviewOnly: true }));
    expect(html.indexOf("Evidence awaiting your review")).toBeLessThan(html.indexOf("Verified the published opening hours."));
    expect(html.indexOf("Verified the published opening hours.")).toBeLessThan(html.indexOf("Save review"));
    expect(html.indexOf("Save review")).toBeLessThan(html.indexOf("Daily training and reports"));
  });

  it("puts a permitted readiness decision ahead of the activity history", async () => {
    const detail = enrollmentDetail();
    reads.detail.mockResolvedValue({ ...detail, status: "READINESS_REVIEW", permissions: { ...detail.permissions, decide: true } });
    const html = await screen("my-reviews", { reference: "enrollment-a" });
    expect(html).toContain("Save readiness decision");
    expect(html.indexOf("Save readiness decision")).toBeLessThan(html.indexOf("Training requirements"));
  });

  it("shows the start action for an unopened orientation before its requirements", async () => {
    reads.detail.mockResolvedValue({ ...enrollmentDetail(), status: "NOT_STARTED", progress: [], nextRequirement: null });
    const html = await screen("my-onboarding", { reference: "enrollment-a" });
    expect(html).toContain("Start orientation");
    expect(html).not.toContain("Continue training");
    expect(html).not.toContain("Request readiness review");
  });

  it("withholds review controls from read-only staff and keeps denied records private", async () => {
    const detail = enrollmentDetail(true);
    detail.permissions.review = false;
    reads.detail.mockResolvedValue(detail);
    expect(await screen("onboarding", { reference: "enrollment-a" })).not.toContain("Save review");
    reads.detail.mockRejectedValue(new AccessError("Unavailable"));
    const denied = await screen("my-reviews", { reference: "enrollment-a" });
    expect(denied).toContain("Return to workspace");
    expect(denied).not.toContain(detail.candidate);
  });
});
