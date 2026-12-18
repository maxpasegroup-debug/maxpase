import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { JobLeads } from "@server/views/app/nicejobs/job-leads";
import { LevelToolContent } from "@server/views/app/nicejobs/level-tool-content";
import { JobSections } from "@server/views/app/nicejobs/job-levels-home";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";

const list = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/level-leads", () => ({ levelLeads: { list } }));
vi.mock("@server/view-actions/ssr-function", () => ({ saveLevelLead: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));

const level: ParticipantLevel = { id: "level-1", jobKey: "JOB-001/advisor", name: "Academic Advisor",
  role: "Advisor", status: "Available", description: "Help students" };
const props: OverviewPageProps = { worker: false, context: {} as OverviewPageProps["context"], view: "level-leads", userId: "participant", base: "/gateway", realm: "jobs",
  query: { job: level.jobKey, opportunity: "spoofed", search: "Example" } };

it("opens personal lead entry, search and follow-up for the selected job without an assignment", async () => {
  list.mockResolvedValue({ count: 1, rows: [{ id: "contact", name: "Example Learner", phone: "+919876543210",
    notes: "Asked about dates", stage: "New", followUp: new Date("2027-01-10"), revision: 1 }] });
  const html = renderToStaticMarkup(await JobLeads({ ...props, level }));
  expect(list).toHaveBeenCalledWith("participant", level.jobKey, "Example", undefined);
  for (const label of ["Add lead", "Save lead", "Example Learner", "Update lead and follow-up", "JOB-001/advisor", "https://wa.me/919876543210"]) {
    expect(html).toContain(label);
  }
  expect(html).not.toContain("spoofed");
});

it("opens just the notified lead and links its verified incentive to the reporting month", async () => {
  const id = "280fc08f-acf2-4cc5-a999-80d430ac9de5";
  list.mockResolvedValueOnce({ total: 3, count: 1, due: 0, followUps: 0, verified: 1, pending: 0, corrections: 0, conversion: 33,
    rows: [{ id, name: "Example Learner", phone: "+919876543210", admissionStatus: "VERIFIED", admissionRef: "REF-09",
      reviewedAt: new Date("2026-09-30T19:15Z"), incentivePaise: 50025n }] });
  const context = { account: { planTimezone: "Asia/Kolkata" } } as OverviewPageProps["context"];
  const html = renderToStaticMarkup(await JobLeads({ ...props, context, query: { leadId: id }, level }));
  expect(list).toHaveBeenCalledWith("participant", level.jobKey, "", undefined, undefined, id);
  expect(html).toContain("Show all leads");
  expect(html).toContain("REF-09 · ₹500.25 earned");
  expect(html).toContain("view=earnings-overview&amp;month=2026-10#job-incentives");
  expect(html).not.toMatch(/Report admission|Update lead and follow-up/);
});

it("links straight to job tools beside details and lessons on unlocked jobs", () => {
  const sections = { base: props.base, level };
  const html = renderToStaticMarkup(JobSections(sections));
  expect(html).not.toMatch(/href="#job-(details|lessons)"/);
  expect(html).toMatch(/<a(?=[^>]*tool=job-details)(?=[^>]*aria-current="page")[^>]*>/);
  expect(html).not.toMatch(/Get Help|worker-help|Job tools|#level-small-jobs|#job-resources/);
  const assigned = renderToStaticMarkup(JobSections({ ...sections,
    level: { ...level, assignment: { id: "team-1", total: 2, completed: 0 } } }));
  for (const nav of [html, assigned]) {
    const labels = [...nav.matchAll(/<a\b[^>]*>(.*?)<\/a>/g)].map(match => match[1].replace(/<[^>]+>/g, ""));
    expect(labels).toEqual(["Job Details", "Lessons", "Live Sessions", "My Leads", "Marketing Kit"]);
  }
  for (const tool of ["job-details", "lessons", "live-sessions", "level-leads", "share-resources"]) {
    const path = "/gateway?view=level-details&amp;job=JOB-001%2Fadvisor";
    expect(html).toContain(path + "&amp;tool=" + tool);
    expect(assigned).toContain(path + "&amp;assignmentId=team-1&amp;tool=" + tool);
  }
  for (const status of ["Locked", "Coming soon"] as const) {
    expect(JobSections({ ...sections, level: { ...level, status } })).toBeNull();
  }
});

it.each(["live-sessions", "level-leads", "share-resources"])("keeps %s closed for locked levels", async view => {
  const html = renderToStaticMarkup(await LevelToolContent({ props: { ...props, view }, level: { ...level, status: "Locked" } }));
  expect(html).toContain("Unlock this level");
  expect(html).not.toContain("Save lead");
});
