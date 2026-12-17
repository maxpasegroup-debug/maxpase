import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { OverviewTraining } from "@server/views/app/nicejobs/overview-opportunity-training";
import { JobJourney, JoinedJobJourneys } from "@server/views/app/nicejobs/job-journey";
import { ShareResources } from "@server/views/app/nicejobs/share-resources";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

const assignments = vi.hoisted(() => vi.fn());
const jobResources = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/referrals", () => ({ referralService: { assignments: vi.fn().mockResolvedValue([]) } }));
vi.mock("@server/services/nicejobs/applications", async importOriginal => ({
  ...await importOriginal<typeof import("@server/services/nicejobs/applications")>(),
  applicationService: { jobResources },
}));
vi.mock("@server/services/nicejobs/participant-assignments", () => ({ readParticipantAssignments: assignments }));
const list = vi.hoisted(() => vi.fn());
const assigned = vi.hoisted(() => vi.fn());
const journeys = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/advisor-training", () => ({ advisorTraining: { assigned, journeys } }));
vi.mock("@server/view-actions/ssr-function", () => ({ saveAdvisorTraining: vi.fn() }));
vi.mock("@server/services/nicejobs/onboarding", async importOriginal => ({
  ...await importOriginal<typeof import("@server/services/nicejobs/onboarding")>(), onboardingService: { list },
}));
vi.mock("@server/services/nicejobs/training-sessions", () => ({ trainingSessions: { upcoming: vi.fn().mockResolvedValue([]) } }));
vi.mock("@server/services/nicejobs/participant-dashboard", () => ({
  dashboardRead: async (read: () => unknown) => ({ status: "AVAILABLE", data: await read() }),
}));

async function page(topic?: string, authorized = true, worker = false) {
  const props = { base: "/gateway", userId: "learner", worker, query: { topic },
    context: { navigation: { status: "AVAILABLE", data: { training: { own: authorized } } } },
  } as unknown as OverviewPageProps;
  return renderToStaticMarkup(await OverviewTraining(props));
}

beforeEach(() => {
  jobResources.mockReset().mockResolvedValue([]);
  assignments.mockReset().mockResolvedValue([]);
  list.mockReset().mockResolvedValue({ records: [], nextCursor: null });
  assigned.mockReset().mockResolvedValue({ lessons: [] });
});

it("shows the advisor’s assigned lesson and current review status", async () => {
  assigned.mockResolvedValue({ lessons: [{ id: "lesson", title: "Explain the PBA programme", jobTitle: "Academic Advisor", instructions: "Reply to the student.", resources: [],
    attempts: [{ id: "practice", attempt: 1, status: "COMPLETE", response: "My reply", feedback: "Clear explanation." }] }] });
  const library = await page();
  expect(library).toContain("Explain the PBA programme · Complete");
  expect(library).toContain("Job · Academic Advisor");
  expect(library).toContain("Training resources");
  expect(library).not.toContain("Onboarding &amp; Basics");
  expect(library).not.toContain("No opportunity training has been assigned");
  expect(assigned).toHaveBeenCalledWith("learner", undefined);
});

it("shows standalone reading and posting materials with their audiences on the same training page", async () => {
  assigned.mockResolvedValue({ lessons: [{ id: "general", title: "Welcome guide", jobTitle: null, instructions: "",
    resources: [{ kind: "text", title: "Getting started", value: "Read the welcome guide." }], attempts: [] }] });
  jobResources.mockResolvedValue([{ reference: "accepted", title: "PBA Programme Counsellor", resources: [
    { kind: "file", id: "training-clip", category: "Training material", mediaType: "VIDEO", title: "Admissions clip" },
    { kind: "link", id: "brief", category: "Training material", title: "Admissions briefing", url: "https://example.org/brief" },
    { kind: "link", id: "promo", category: "Marketing material", title: "Promotional flyer", url: "https://example.org/flyer" },
  ] }]);
  const library = await page();
  for (const label of ["Welcome guide", "General training", "Training by job", "PBA Programme Counsellor resources", "Admissions briefing"]) {
    expect(library).toContain(label);
  }
  expect(library).toContain("<video");
  expect(library).toContain("topic=media-lesson");
  expect(library).toContain("training-clip?jobApplication=accepted&amp;preview=true");
  expect(library).not.toContain("Submit for review");
  expect(library).not.toContain("Promotional flyer");
  expect(library).not.toContain("No opportunity training has been assigned");
});

it("opens all three media controls with the viewer’s own job video", async () => {
  const empty = await page("media-lesson");
  expect(empty).not.toContain("<video");
  jobResources.mockResolvedValue([{ reference: "owned", title: "Academic Advisor", resources: [
    { id: "intro", kind: "file", title: "Programme introduction", mediaType: "VIDEO" },
  ] }]);
  const lesson = await page("media-lesson");
  expect(jobResources).toHaveBeenCalledWith("learner");
  expect(lesson).toContain("Explore your job materials");
  expect(lesson).toContain("<audio");
  expect(lesson).toContain("/training/review-job-materials.mp3");
  expect(lesson).toContain("<video");
  expect(lesson).toContain("/content/intro?jobApplication=owned&amp;preview=true");
  expect(lesson).toContain("Enlarge image: Three people discussing a question around a laptop");
  expect(lesson).not.toContain("Submit for review");
});

it("opens job files, plays audio and keeps library links in Job materials before a worker assignment starts", async () => {
  jobResources.mockResolvedValue([{ reference: "accepted", title: "Programme Counsellor", resources: [
    { kind: "file", id: "brochure", category: "Marketing material", mediaType: "PDF", title: "PBA brochure" },
    { kind: "file", id: "clip", category: "Training material", mediaType: "VIDEO", title: "Walkthrough" },
    { kind: "file", id: "flyer", category: "Marketing material", mediaType: "IMAGE", title: "Programme flyer" },
    { kind: "file", id: "pitch", category: "Resource", mediaType: "AUDIO", title: "Programme introduction" },
    { kind: "link", id: "website", category: "Resource", title: "Programme website", url: "https://example.org/pba" },
    { kind: "library", id: "brief", category: "Marketing material", title: "Campaign brief" },
  ] }]);
  const html = renderToStaticMarkup(await ShareResources({ userId: "participant", base: "/gateway", realm: "corporate", query: {} } as OverviewPageProps));
  for (const text of ["Programme Counsellor resources", "PBA brochure", "Marketing material · PDF", "Campaign brief", "https://example.org/pba",
    "/content/brochure?jobApplication=accepted", "/content/pitch?jobApplication=accepted&amp;preview=true", "view=share-resources&amp;application=accepted&amp;material=brief"]) {
    expect(html).toContain(text);
  }
  expect(html).toContain("<audio");
  expect(html).toContain("Enlarge image: Programme flyer");
  expect(html).toContain("/content/flyer?jobApplication=accepted&amp;preview=true");
  expect(jobResources).toHaveBeenCalledWith("participant");
});

it("shows the empty training state to an unassigned participant and protects a direct role training link", async () => {
  const library = await page(undefined, false);
  expect(library).not.toContain("practice guide");
  expect(library).toContain("No opportunity training has been assigned");
  expect(library).not.toContain("Defence Career Mentor Overview");
  expect(await page("nidus", false)).toContain("unavailable for your current learning path");
  expect(list).not.toHaveBeenCalled();
});

it("uses the participant’s uncancelled enrollment to select the matching practice guide", async () => {
  list.mockResolvedValue({ records: [{ opportunityCode: "JOB-001" }], nextCursor: null });
  expect(await page("aira")).toContain("Introduce PBA");
  expect(await page("nidus")).toContain("unavailable for your current learning path");
  expect(list).toHaveBeenCalledWith("learner", true, expect.objectContaining({ omitCancelled: true }));
});

it("finds own role access outside the first page without granting another role", async () => {
  list.mockImplementation((_user: string, _own: boolean, filter: {roleCode?: string}) => {
    if (!filter.roleCode) return { records: [], nextCursor: "more" };
    return { records: filter.roleCode === "JOB-DCM" ? [{ opportunityCode: "JOB-DCM" }] : [], nextCursor: null };
  });
  expect(await page("nidus")).toContain("Explain the mentor role");
  expect(await page("aira")).toContain("unavailable for your current learning path");
});


it("opens the exact practical assignment and shows its completed job count", async () => {
  assignments.mockResolvedValue([{ id: "active-assignment", templateCode: "JOB-001", title: "Academic Advisor", completed: 1, total: 3 }]);
  const library = await page(undefined, true, true);
  expect(library).toContain("1 of 3 jobs completed");
  expect(library).toContain("view=level-details&amp;assignmentId=active-assignment#level-small-jobs");
  expect(library).toContain("Practical training");
});

it("opens lessons for the selected job and level and preserves that selection across pages", async () => {
  const props = { base: "/gateway", userId: "learner" };
  const advisor = { reference: "advisor", title: "Academic Advisor", levels: [{ position: 2, title: "Admissions", lessons: 15 }] };
  const tutor = { reference: "tutor", title: "Tutor", levels: [{ position: 1, title: "Teaching", lessons: 1 }] };
  journeys.mockResolvedValueOnce([advisor, tutor]).mockResolvedValue([advisor]);
  const home = renderToStaticMarkup(await JoinedJobJourneys(props));
  expect(home).toContain("reference=advisor&amp;tab=journey&amp;level=2");
  expect(home).toContain("reference=tutor&amp;tab=journey&amp;level=1");
  assigned.mockResolvedValue({ lessons: [{ id: "welcome", title: "Welcome", instructions: "", attempts: [],
    resources: [{ kind: "file", title: "Introduction", mediaType: "AUDIO", value: "recording" }] }], next: "cursor" });
  const html = renderToStaticMarkup(await JobJourney({ ...props, reference: "advisor", query: { level: "2" } }));
  expect(assigned).toHaveBeenCalledWith("learner", undefined, { reference: "advisor", position: 2 });
  expect(html).toContain("Level 2 · Admissions");
  expect(html).toContain("<audio");
  expect(html).toContain("reference=advisor&amp;level=2&amp;lessonAfter=cursor");
  const invalid = renderToStaticMarkup(await JobJourney({ ...props, reference: "advisor", query: { level: "1" } }));
  expect(invalid).toContain("Choose a published level");
  expect(invalid).not.toContain("recording");
});
