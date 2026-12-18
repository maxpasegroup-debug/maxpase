import { createElement } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { OverviewJourney } from "@server/views/app/nicejobs/overview-journey";
import { PostedJobList } from "@server/views/app/nicejobs/posted-job-list";
import { TrainingLibrary } from "@server/views/app/nicejobs/overview-opportunity-training";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

vi.mock("server-only", () => ({}));
const ownTask = vi.hoisted(() => vi.fn());
vi.mock(import("@server/services/nicejobs/employee"), async original => {
  const employee = await original();
  return { ...employee, employeeService: { ...employee.employeeService, ownTask } };
});

const base = "/sites/jobs/gateway";
it("opens the chosen Mission role and directs a locked participant to their Journey", () => {
  const role = {id:"mentor",title:"Mentor",slots:1,remaining:1,completedLevels:1,minimumCompletedLevels:1,incentive:""};
  const job = {versionId:"campus", company:"Campus", title:"Mentor", role};
  const html = renderToStaticMarkup(createElement(PostedJobList, {base, openings:[job,
    {...job,title:"Advisor",role:{...role,id:"advisor",minimumCompletedLevels:3}},
    {versionId:"office",company:"Campus",title:"Coordinator"}]}));
  expect(html).toContain("/gateway?view=level-details&amp;versionId=campus&amp;postingRoleId=mentor");
  expect(html).toContain("Requires 3 completed levels");
  expect(html).toContain('href="/sites/jobs/gateway?view=journey-map"');
  expect(html).toContain("view=level-details&amp;versionId=office");
});
async function mission() {
  const props = { base, userId: "worker", worker: true, realm: "jobs", view: "mission-details",
    context: { navigation: { status: "AVAILABLE" } }, query: { task: "job-1", level: "level-2", assignmentId: "assignment", jobsAfter: "page2" },
  } as unknown as OverviewPageProps;
  const stream = await renderToReadableStream(createElement(OverviewJourney, props));
  await stream.allReady;
  return new Response(stream).text();
}

it("shows the assigned job title and preserves the return to the original page of training jobs", async () => {
  ownTask.mockResolvedValueOnce({ task: { id: "job-1", title: "Review the learner brief", status: "COMPLETED", priority: "NORMAL", isLevelTraining: true },
    evidence: [], canPerform: false, lockReason: null });
  const html = await mission();
  expect(html).toContain("<h1>Review the learner brief</h1>");
  expect(html).toContain("Completed");
  expect(html).toContain("view=level-details&amp;level=level-2&amp;assignmentId=assignment&amp;jobsAfter=page2#level-small-jobs");
  expect(html).not.toContain("Start task");
});

it("retries a failed mission read with its original context and offers a way back when access is denied", async () => {
  ownTask.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failed = await mission();
  expect(failed).toContain("Retry mission");
  expect(failed).toContain("view=mission-details&amp;task=job-1&amp;level=level-2&amp;assignmentId=assignment&amp;jobsAfter=page2");
  ownTask.mockRejectedValueOnce(new AccessError());
  const denied = await mission();
  expect(denied).toContain("Choose another mission");
  expect(denied).not.toContain("Retry mission");
});

it("links to the recommended lesson and omits the self-guided section with or without a recommendation", () => {
  const href = base + "?view=mission-details&reference=training&activity=lesson";
  const html = renderToStaticMarkup(createElement(TrainingLibrary, { base, nextActivity: { label: "Recommended next lesson", title: "Orientation", context: "Programme", action: "Resume lesson", href } }));
  expect(html).toContain(href.replaceAll("&", "&amp;"));
  expect(html).toContain("Resume lesson");
  const empty = renderToStaticMarkup(createElement(TrainingLibrary, { base }));
  for (const page of [html, empty]) {
    expect(page).not.toContain("Self-guided practice");
    expect(page).not.toContain("practice-guides");
    expect(page).not.toContain("training-resources&amp;topic=");
  }
  expect(empty).not.toContain("Resume lesson");
});
