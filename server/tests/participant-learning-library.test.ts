import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { OverviewTraining } from "@server/views/app/nicejobs/overview-opportunity-training";
import { JobJourney, JoinedJobJourneys } from "@server/views/app/nicejobs/job-journey";
import { ShareResources } from "@server/views/app/nicejobs/share-resources";
import { JobMaterialDetail } from "@server/views/app/nicejobs/posting-materials";
import { OverviewSupport } from "@server/views/app/nicejobs/overview-support";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

const assignments = vi.hoisted(() => vi.fn());
const jobResources = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/referrals", () => ({ referralService: { assignments: vi.fn().mockResolvedValue([]) } }));
vi.mock("@server/services/nicejobs/applications", async importOriginal => ({
  ...await importOriginal<typeof import("@server/services/nicejobs/applications")>(),
  applicationService: { jobResources, jobTrainingMaterial: vi.fn().mockResolvedValue({ title: "Campaign brief", jobTitle: "Advisor", body: "Read this guide.", steps: [] }) },
}));
vi.mock("@server/services/nicejobs/participant-assignments", () => ({ readParticipantAssignments: assignments }));
const list = vi.hoisted(() => vi.fn());
const assigned = vi.hoisted(() => vi.fn());
const journeys = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/advisor-training", () => ({ advisorTraining: { assigned, journeys } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));
vi.mock("@server/view-actions/ssr-function", () => ({ saveAdvisorTraining: vi.fn(), saveLevelLead: vi.fn() }));
vi.mock("@server/services/nicejobs/onboarding", async importOriginal => ({
  ...await importOriginal<typeof import("@server/services/nicejobs/onboarding")>(), onboardingService: { list },
}));
vi.mock("@server/services/nicejobs/training-sessions", () => ({ trainingSessions: { upcoming: vi.fn().mockResolvedValue([]) } }));
vi.mock("@server/services/nicejobs/level-leads", () => ({ levelLeads: { link: async () => null } }));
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
  assigned.mockResolvedValue({ lessons: [{ id: "lesson", title: "Explain the PBA programme", jobTitle: "Academic Advisor", practiceTasks: [{ id: "reply", prompt: "Reply to the student." }], resources: [],
    attempts: [{ id: "practice", taskId: "reply", taskNumber: 1, instructionsSnapshot: "Reply to the student.", attempt: 1, status: "COMPLETE", response: "My reply", feedback: "Clear explanation." }] }] });
  const library = await page();
  expect(library).toContain("Explain the PBA programme · Complete");
  expect(library).toContain("Job · Academic Advisor");
  expect(library).toContain("Training resources");
  expect(library).not.toContain("Onboarding &amp; Basics");
  expect(library).not.toContain("No opportunity training has been assigned");
  expect(assigned).toHaveBeenCalledWith("learner", undefined);
});

it("shows standalone reading and posting materials with their audiences on the same training page", async () => {
  assigned.mockResolvedValue({ lessons: [{ id: "general", title: "Welcome guide", jobTitle: null, practiceTasks: [],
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
  assigned.mockResolvedValue({ lessons: [{ id: "welcome", title: "Welcome", practiceTasks: [], attempts: [],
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

it("opens only the unlocked job’s marketing files and library resources without an application", async () => {
  const job = "JOB-001/advisor";
  jobResources.mockResolvedValue([{ reference: job, title: "Advisor", resources: [
    { kind: "file", id: "brochure", category: "Marketing material", mediaType: "PDF", title: "PBA brochure" },
    { kind: "library", id: "brief", category: "Resource", title: "Campaign brief" },
    { kind: "file", id: "clip", category: "Training material", mediaType: "VIDEO", title: "Internal walkthrough" },
  ] }]);
  const html = renderToStaticMarkup(await ShareResources({ userId: "participant", base: "/gateway", realm: "jobs",
    view: "share-resources", worker: false, context: {} as OverviewPageProps["context"], query: { job, tool: "share-resources" } })).replaceAll("&amp;", "&");
  expect(jobResources).toHaveBeenCalledWith("participant", {jobKey: job});
  expect(html).toContain("/content/brochure?levelJob=JOB-001%2Fadvisor");
  expect(html).toContain("view=level-details&job=JOB-001%2Fadvisor&material=brief&tool=share-resources");
  expect(html).toContain("Create referral link");
  expect(html).not.toContain("Internal walkthrough");
  expect(html).not.toMatch(/accept a job|active assignment/i);
});

it("returns a reader to the selected lesson or the same filtered Marketing Kit", async () => {
  const job = "JOB-001/advisor";
  const lesson = "280fc08f-acf2-4cc5-a999-80d430ac9de5";
  const reading = renderToStaticMarkup(await JobMaterialDetail({ userId: "participant", base: "/gateway", job,
    application: { jobKey: job }, view: "training-resources", material: "brief", origin: { lesson } })).replaceAll("&amp;", "&");
  expect(reading).toContain("job=JOB-001%2Fadvisor&tool=lessons&lesson=" + lesson + "#lesson-" + lesson);

  jobResources.mockResolvedValue([{ reference: job, title: "Advisor", resources: [
    { kind: "library", id: "brief", category: "Marketing material", title: "Campaign brief" },
    { kind: "library", id: "other", category: "Marketing material", title: "Other guide" },
  ] }]);
  const props: OverviewPageProps = { userId: "participant", base: "/gateway", realm: "jobs", view: "share-resources",
    worker: false, context: {} as OverviewPageProps["context"], query: { job, tool: "share-resources", format: "Guides", materialSearch: "Campaign brief" } };
  const list = renderToStaticMarkup(await ShareResources(props)).replaceAll("&amp;", "&");
  expect(list).toContain("material=brief&tool=share-resources&materialSearch=Campaign+brief&format=Guides");
  expect(list).not.toContain("Other guide");
  const detail = renderToStaticMarkup(await ShareResources({ ...props, query: { ...props.query, material: "brief" } })).replaceAll("&amp;", "&");
  expect(detail).toContain("job=JOB-001%2Fadvisor&tool=share-resources&materialSearch=Campaign+brief&format=Guides");
});

it("keeps the chosen job through help topics and opens its own tutorial actions", () => {
  const html = renderToStaticMarkup(OverviewSupport({ base: "/gateway", realm: "jobs", worker: false,
    query: { topic: "tutorials", helpJob: "JOB-001/advisor" } })).replaceAll("&amp;", "&");
  expect(html).toContain("view=worker-help&helpJob=JOB-001%2Fadvisor&topic=request#support-topic");
  for (const destination of ["&tool=lessons", "&tool=level-leads", "&tool=share-resources"]) {
    expect(html).toContain("view=level-details&job=JOB-001%2Fadvisor" + destination);
  }
});
