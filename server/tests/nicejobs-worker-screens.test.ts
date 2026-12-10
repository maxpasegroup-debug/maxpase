import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { EmployeeWorkspace } from "@server/views/app/nicejobs/employee-workspace";
import { MonthlyActivityPlansWorkspace } from "@server/views/app/nicejobs/monthly-activity-plans-workspace";

const reads = vi.hoisted(() => ({ day: vi.fn(), work: vi.fn(), workforce: vi.fn(), overview: vi.fn() }));
vi.mock("@server/services/nicejobs/employee", () => ({ employeeService: reads }));
vi.mock("@server/services/nicejobs/monthly-activity-plans", () => ({ monthlyActivityPlans: reads }));
vi.mock("@server/views/app/nicejobs/goals-panel", () => ({ GoalsPanel: () => "30-day goals" }));
vi.mock("@server/views/app/nicejobs/learning-overview", () => ({ LearningOverview: () => "Your learning" }));
vi.mock("@server/views/app/nicejobs/earnings-summary", () => ({ EarningsSummary: () => "Earnings and payout" }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction: vi.fn() }));
vi.mock("next/navigation", async real => ({ ...await real<typeof import("next/navigation")>(), useRouter: () => ({ refresh: vi.fn() }) }));

const assignment = { id: "assignment-a", name: "Test participant", title: "Outreach coordinator", company: "Test employer", division: "Operations", companyId: "company-a", divisionId: "division-a", manager: "Team manager" };
const task = { id: "task-a", title: "Verify opening hours", description: "Record the hours confirmed by the coordinator.", priority: "HIGH", status: "TODO", dueDate: new Date("2026-12-10T11:00:00Z"), evidenceRequired: true, revision: 2 };
function dayRecord() {
  return { assignment, date: "2026-12-10", timezone: "Asia/Kolkata", tasks: [task], completed: [], blockers: [], reports: [],
    totals: { assigned: 3, pending: 2, today: 1, overdue: 1, completed: 1 }, canReadTasks: true, canPerform: true, canReport: true, canBlock: true,
    knowledge: [], leads: { status: "NOT_CONFIGURED", counts: null, overdue: [] } };
}
function monthRecord() {
  const choices = Array.from({ length: 7 }, (_, i) => ({ id: "activity-" + i, title: "Check-in " + (i + 1), frequency: "DAILY", revision: 1, weekday: null }));
  return { assignment, month: "2026-12", timezone: "Asia/Kolkata", choices, items: choices.slice(0, 1), history: [],
    status: null, closedAt: null, canClose: false, canRollover: false, reportDays: null, preview: "record-revision",
    schedule: Array.from({ length: 28 }, (_, i) => ({ date: "2026-12-" + String(i + 1).padStart(2, "0"), title: "Scheduled activity " + (i + 1), expired: i < 9, task: null })) };
}
const props = { userId: "viewer", base: "/sites/jobs/gateway", realm: "jobs" };
async function worker(view: string, extra: Record<string, string> = {}) {
  return renderToStaticMarkup(await EmployeeWorkspace({ ...props, query: { view, workspaceId: assignment.id, ...extra } }));
}
async function monthly(extra: Record<string, string | string[]> = {}) {
  return renderToStaticMarkup(await MonthlyActivityPlansWorkspace({ ...props, base: "/sites/jobs/admin", query: { companyId: assignment.companyId, month: "2026-12", ...extra } }));
}

describe("worker daily activity and monthly planning screens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reads.day.mockResolvedValue(dayRecord());
    reads.work.mockResolvedValue({ records: [], nextCursor: null });
    reads.workforce.mockResolvedValue({ records: [assignment], nextCursor: "another-page" });
    reads.overview.mockResolvedValue(monthRecord());
  });
  it("leads My Day with the priority task and keeps the selected workspace on its actions", async () => {
    const html = await worker("my-day");
    expect(html.indexOf("Priority task")).toBeLessThan(html.indexOf("30-day goals"));
    expect(html.match(/id="task-task-a"/g)).toHaveLength(1);
    expect(html).toContain("Start or complete task");
    expect(html).toContain("view=my-work&amp;workspaceId=assignment-a&amp;workView=overdue");
    expect(html).toContain('id="my-blockers"');
    expect(html).toContain('id="my-reports"');
    expect(reads.day).toHaveBeenCalledWith("viewer", undefined, assignment.id);
  });
  it("groups returned work by status and keeps the search and assignment on cursor links", async () => {
    reads.work.mockResolvedValue({ records: [{ ...task, status: "COMPLETED" }, { ...task, id: "other", title: "Send the brief", isLevelTraining: true, status: "IN_PROGRESS" }], nextCursor: "page-b" });
    const html = await worker("my-work", { workView: "level", search: "brief", cursor: "page-a" });
    expect(html.indexOf("Send the brief")).toBeLessThan(html.indexOf("Verify opening hours"));
    expect(html).toContain('data-status="IN_PROGRESS"');
    expect(html).toContain(">Practical training</span>");
    expect(html).toContain("workView=level&amp;search=brief&amp;cursor=page-b");
    expect(reads.work).toHaveBeenCalledWith("viewer", { workspaceId: assignment.id, view: "level", search: "brief", after: "page-a" });
  });
  it("distinguishes empty, filtered and access-limited work", async () => {
    expect(await worker("my-work")).toContain("No work assigned yet");
    expect(await worker("my-work", { search: "unknown" })).toContain("No matching tasks");
    reads.day.mockResolvedValue({ ...dayRecord(), totals: null, canReadTasks: false, canReport: false, canBlock: false, canPerform: false });
    const denied = await worker("my-day");
    expect(denied).toContain("Daily report unavailable");
    expect(denied).not.toContain("Start or complete task");
    expect(denied).not.toContain("Report a blocker");
    expect(denied).not.toContain("Verify opening hours");
  });
  it("places today’s entry before report history and prefills a correction with the latest revision", async () => {
    expect(await worker("worker-reports")).toContain("Your submitted reports and corrections will appear here.");
    reads.day.mockResolvedValue({ ...dayRecord(), reports: [{ id: "report-a", revision: 2, reportDate: "2026-12-10", notes: "Called the coordinator", submittedAt: new Date("2026-12-10T12:00:00Z") }] });
    const html = await worker("worker-reports");
    expect(html).toContain("Correct today");
    expect(html).toContain("Correction reason");
    expect(html).toMatch(/<textarea[^>]*name="notes"[^>]*>Called the coordinator<\/textarea>/);
    expect(html.indexOf("Today’s report")).toBeLessThan(html.indexOf("Recent reports"));
    expect(html).toContain("Revision 2");
  });
  it("retains directory scope and cursor when choosing an active assignment", async () => {
    const html = await monthly({ search: "Outreach", cursor: "last-person" });
    expect(reads.workforce).toHaveBeenCalledWith("viewer", { companyId: assignment.companyId, divisionId: undefined, status: "ACTIVE", search: "Outreach", after: "last-person" });
    expect(html).toContain("search=Outreach&amp;cursor=last-person&amp;assignmentId=assignment-a");
    reads.workforce.mockResolvedValue({ records: [], nextCursor: null });
    expect(await monthly({ search: "missing" })).toContain("No matching assignments");
  });
  it("pages the preview without losing the selected templates or changing what can be generated", async () => {
    const html = await monthly({ assignmentId: assignment.id, templateId: ["activity-0","activity-1"], schedulePage: "2" });
    expect(reads.overview).toHaveBeenCalledWith("viewer", assignment.id, "2026-12", ["activity-0","activity-1"]);
    expect(html).toContain("Page 2 of 2");
    expect(html).toContain("Scheduled activity 28");
    expect(html).not.toContain(">Scheduled activity 1<");
    expect(html).toContain("templateId=activity-0&amp;templateId=activity-1");
    expect(html.indexOf("Generate scheduled tasks")).toBeLessThan(html.indexOf("Monthly activity schedule"));
    const filtered = await monthly({ assignmentId: assignment.id, scheduleStatus: "DATE_PASSED" });
    expect(filtered).toContain("Scheduled activity 9");
    expect(filtered).not.toContain(">Scheduled activity 10<");
  });
  it("exposes closure and rollover only for eligible records", async () => {
    reads.overview.mockResolvedValue({ ...monthRecord(), status: "OPEN", canClose: true, reportDays: 2 });
    const open = await monthly({ assignmentId: assignment.id });
    expect(open).toContain("Close month");
    expect(open).toContain("Days reported");
    expect(open).not.toContain("Carry templates into next month");
    reads.overview.mockResolvedValue({ ...monthRecord(), status: "CLOSED", canRollover: true, note: "Reviewed and signed" });
    const closed = await monthly({ assignmentId: assignment.id });
    expect(closed).toContain("Reviewed and signed");
    expect(closed).toContain("Carry templates into next month");
    expect(closed).not.toContain("Generate scheduled tasks");
    expect(closed).not.toContain("Days reported");
  });
  it("handles missing templates and rejects a plan outside the selected business area", async () => {
    reads.overview.mockResolvedValue({ ...monthRecord(), choices: [], items: [], schedule: [] });
    const html = await monthly({ assignmentId: assignment.id });
    expect(html).toContain("No scheduled activities");
    expect(html).toContain("Manage reusable templates");
    expect(html).not.toContain("Generate scheduled tasks");
    await expect(monthly({ divisionId: "other", assignmentId: assignment.id })).rejects.toThrow(AccessError);
  });
});
