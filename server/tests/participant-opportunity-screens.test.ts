import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { ExploreOpportunities } from "@server/views/app/nicejobs/explore-opportunities";
import { OverviewOpportunity } from "@server/views/app/nicejobs/overview-opportunity";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

vi.mock("server-only", () => ({}));
const reads = vi.hoisted(() => ({ opportunities: vi.fn(), list: vi.fn(), options: vi.fn(), assignments: vi.fn(), detail: vi.fn() }));
vi.mock(import("@server/services/nicejobs/applications"), async original => {
  const services = await original();
  return { ...services, applicationService: { ...services.applicationService, opportunities: reads.opportunities, list: reads.list, options: reads.options } };
});
vi.mock(import("@server/services/nicejobs/recruitment"), async original => {
  const services = await original();
  return { ...services, recruitmentService: { ...services.recruitmentService, detail: reads.detail } };
});
vi.mock(import("@server/services/nicejobs/referrals"), async original => {
  const services = await original();
  return { ...services, referralService: { ...services.referralService, assignments: reads.assignments } };
});
vi.mock("@server/services/nicejobs/participant-assignments", () => ({ readParticipantAssignments: reads.assignments }));

const base = "/sites/jobs/gateway";
const search = { search: "Support", divisionId: "area1", cursor: "page2" };
const context = "search=Support&amp;divisionId=area1&amp;cursor=page2";
const job = { id: "v1", title: "Learner support", company: "Training studio", code: "role", description: "Review learner briefs" };
const application = { reference: "app1", title: job.title, status: "OFFER", versionId: job.id };
const offer = { active: true, status: "ISSUED", reference: "offer1", snapshot: {}, number: 1, issuedAt: new Date("2026-02-01T12:00:00Z") };

beforeEach(() => {
  vi.resetAllMocks();
  reads.list.mockResolvedValue({ records: [] });
  reads.opportunities.mockResolvedValue({ records: [job], nextCursor: "page3" });
  reads.options.mockResolvedValue({ divisions: [{ id: "area1", name: "Campus" }] });
  reads.assignments.mockResolvedValue([]);
});

async function render(view: "opportunities" | "opportunity-details" | "opportunity-agreement", query: Record<string, string>) {
  const props = { userId: "participant", realm: "jobs", base, view, query } as OverviewPageProps;
  const element = view === "opportunities" ? await ExploreOpportunities({ userId: props.userId, base, query }) : createElement(OverviewOpportunity, props);
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return new Response(stream).text();
}

it("keeps search and area on pagination and the original page when opening a role", async () => {
  const html = await render("opportunities", search);
  expect(reads.opportunities).toHaveBeenCalledWith("participant", { search: "Support", divisionId: "area1", after: "page2", limit: 12 });
  expect(html).toContain("view=opportunity-details&amp;versionId=v1&amp;" + context);
  expect(html).toContain("view=opportunities&amp;search=Support&amp;divisionId=area1&amp;cursor=page3");
  expect(html).toContain('view=opportunities&amp;search=Support&amp;divisionId=area1"');
});

it("offers a retry for a failed search and reset for an empty search", async () => {
  reads.opportunities.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failure = await render("opportunities", search);
  expect(failure).toContain("Opportunities are temporarily unavailable");
  expect(failure).toContain("view=opportunities&amp;" + context);
  reads.opportunities.mockResolvedValueOnce({ records: [] });
  const empty = await render("opportunities", search);
  expect(empty).toContain("No matching jobs");
  expect(empty).toContain("Show all jobs");
});

it("shows the role's current action and carries the return context into the agreement", async () => {
  reads.list.mockResolvedValueOnce({ records: [application] });
  const html = await render("opportunity-details", { versionId: job.id, ...search });
  expect(html).toMatch(/<h1[^>]*>Learner support<\/h1>/);
  expect(html).toContain("Review agreement");
  expect(html).toContain("view=opportunity-agreement&amp;reference=app1&amp;versionId=v1&amp;" + context);
  expect(html).toContain("view=opportunities&amp;" + context);
  reads.list.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failed = await render("opportunity-details", { versionId: job.id, ...search });
  expect(failed).toContain("Retry opportunity");
  expect(failed).toContain("View journey");
  expect(failed).not.toContain("Start application");
});

it("distinguishes a failed agreement read, an inaccessible offer and an empty history", async () => {
  reads.list.mockRejectedValueOnce(new NiceJobsUnavailable());
  const failed = await render("opportunity-agreement", search);
  expect(failed).toContain("Retry agreements");
  expect(failed).not.toContain("No issued agreement");
  reads.detail.mockRejectedValueOnce(new AccessError());
  expect(await render("opportunity-agreement", { reference: "foreign" })).toContain("Agreement unavailable");
  expect(await render("opportunity-agreement", {})).toContain("No issued agreement available");
});

it("uses the application title for an older offer and only accepts a current issued version", async () => {
  reads.list.mockResolvedValue({ records: [application] });
  reads.detail.mockResolvedValue({ status: "OFFER", offers: [offer], timezone: null, revision: 1 });
  const html = await render("opportunity-agreement", { reference: application.reference, versionId: job.id, ...search });
  expect(html).toMatch(/<h1[^>]*>Learner support<\/h1>/);
  expect(html).toContain("2026-02-01T12:00:00.000Z");
  expect(html).toContain("Accept &amp; Continue");
  expect(html).toContain("view=opportunity-details&amp;versionId=v1&amp;" + context);
  for (const patch of [{ expired: true }, { active: false }, { status: "ACCEPTED" }]) {
    reads.detail.mockResolvedValueOnce({ status: "OFFER", offers: [{ ...offer, ...patch }] });
    expect(await render("opportunity-agreement", { reference: application.reference })).not.toContain("Accept &amp; Continue");
  }
});

it("shows each job’s level requirement and only links eligible jobs with open slots to the application form", async () => {
  const roles = [
    { id: "open", title: "General assistant", remaining: 1, minimumCompletedLevels: 0 },
    { id: "eligible", title: "Coordinator", remaining: 1, minimumCompletedLevels: 1, completedLevels: 1 },
    { id: "locked", title: "Mentor", remaining: 1, minimumCompletedLevels: 2, completedLevels: 1 },
    { id: "full", title: "Tutor", remaining: 0, minimumCompletedLevels: 0 },
  ];
  reads.opportunities.mockResolvedValue({ records: [{ ...job, roles }], nextCursor: null });
  const html = await render("opportunities", {});
  expect(html).toContain("Open to all participants");
  expect(html).toContain("Requires 2 completed levels");
  expect(html).toContain("You’ve completed 1");
  expect(html).toContain("/gateway?view=level-details&amp;versionId=v1&amp;postingRoleId=open");
  expect(html).toContain("/gateway?view=level-details&amp;versionId=v1&amp;postingRoleId=eligible");
  expect(html).not.toMatch(/\/apply\/v1\/(locked|full)/);
  reads.opportunities.mockResolvedValue({ records: [{ ...job, roles: [roles[2]] }], nextCursor: null });
  const detail = await render("opportunity-details", { versionId: job.id });
  expect(detail).toContain("Requires 2 completed levels");
  expect(detail).not.toContain("Start application");
});
