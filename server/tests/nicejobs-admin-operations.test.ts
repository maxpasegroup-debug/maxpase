import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { WorkforceControlWorkspace } from "@server/views/app/nicejobs/workforce-control-workspace";

const services = vi.hoisted(() => ({
  workQueue: vi.fn(), reviewCounts: vi.fn(), executions: vi.fn(), list: vi.fn(), options: vi.fn(), exceptions: vi.fn(),
}));
vi.mock("@server/services/nicejobs/command-center", () => ({ workforceCommandCenter: {workQueue: services.workQueue} }));
vi.mock("@server/services/nicejobs/registration-directory", () => ({ registrationDirectory: {reviewCounts: services.reviewCounts} }));
vi.mock("@server/services/nicejobs/automation-control", () => ({ niceJobsAutomationControl: services }));
vi.mock("@server/services/nicejobs/workforce-exceptions", () => ({ workforceExceptions: {list: services.exceptions} }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction: vi.fn() }));

const date = new Date("2026-12-14T09:25:00Z");
const rawTask = { id: "task", kind: "TASK", title: "Review practice notes", dueAt: date, detail: "Overdue task",
  href: "/app/nicejobs?view=worker-detail&divisionId=training&assignmentId=assignment" };
const command = { company: "Company", companyId: "company", divisions: [], asOf: date, scheduler: "NOT_CONFIGURED", payoutProvider: "NOT_CONFIGURED",
  appeals: [], screening: null, upcomingTasks: null, items: [rawTask],
  managerQueue: { applications: null, offers: null, training: null, missedTasks: [rawTask], help: null },
  metrics: [{key:"ready",label:"Ready for activation",state:"AVAILABLE",value:2,href:"/app/nicejobs?view=activation"}],
};
const render = async (view:string, views:string[], query:Record<string,string>={}) => renderToStaticMarkup(await WorkforceControlWorkspace({
  userId:"admin",realm:"jobs",base:"/sites/jobs/admin",adminViews:views,query:{companyId:"company",divisionId:"training",view,...query},
}));
beforeEach(() => {
  vi.resetAllMocks();
  services.workQueue.mockResolvedValue({data:command,financeAttention:null});
  services.reviewCounts.mockResolvedValue({pending:1,underReview:0});
});
it("shows individual tasks once and links only to authorized workspaces", async () => {
  const html = await render("workforce-command", ["workforce-command","active-workforce"]);
  expect(services.workQueue).toHaveBeenCalledWith("admin", {divisionId:"training"});
  expect(services.reviewCounts).not.toHaveBeenCalled();
  expect(html.match(/Review practice notes/g)).toHaveLength(1);
  expect(html).toContain("Assigned participant · Overdue task");
  expect(html).toContain("view=worker-detail&amp;divisionId=training&amp;assignmentId=assignment&amp;companyId=company");
  expect(html).toContain("Ready for activation");
  expect(html).not.toContain("view=activation");
  expect(html.indexOf("Outstanding work")).toBeLessThan(html.indexOf("Workload by area"));
});
it("carries a registration review from the overview to the full queue", async () => {
  const html = await render("workforce-command", ["workforce-command","registration-review"]);
  expect(services.reviewCounts).toHaveBeenCalledWith("admin","training");
  expect(html).toContain("Registration reviewer · 1 registration");
  expect(html).toContain("status=PENDING#application-queue");
});
it("shows workflow outcomes and hides the detail link when the admin can only read executions", async () => {
  services.executions.mockResolvedValue({ scheduler:"NOT_CONFIGURED", oldestPendingAt:null, lastSucceededAt:null,
    counts:{FAILED:1}, records:[{id:"run",ruleId:"rule",ruleName:"Overdue reminder",status:"FAILED",createdAt:date,attempts:2,failureCode:"NO_SOURCE"}] });
  const restricted = await render("automation-runs", ["automation-runs"]);
  expect(restricted).toContain('aria-label="Workflow executions"');
  expect(restricted).toContain("Overdue reminder");
  expect(restricted).not.toContain("ruleId=rule");
  expect(await render("automation-runs", ["automation-runs","automation-workflows"])).toContain("ruleId=rule");
});
it("keeps workflow and exception rows linked to the selected division", async () => {
  services.list.mockResolvedValue({ divisions:[], records:[{ id:"review", name:"Training reminder", status:"PUBLISHED", trigger:"TASK_DUE", latest:{number:3} }] });
  services.options.mockResolvedValue({divisions:[]});
  const workflows = await render("automation-workflows", ["automation-workflows"]);
  expect(workflows).toContain('aria-label="Workflows"');
  expect(workflows).toContain("divisionId=training&amp;ruleId=review");
  services.exceptions.mockResolvedValue({records:[{id:"late",kind:"OVERDUE_TASK",status:"OPEN",severity:"HIGH",nextAction:"Check the task",ownerUserId:null,sourceRuleId:"review"}]});
  const exceptions = await render("workforce-exceptions", ["workforce-exceptions"]);
  expect(exceptions).toContain("exceptionId=late#exception-detail");
  expect(exceptions).toContain("Check the task");
  expect(exceptions).not.toContain("Open workflow");
});
