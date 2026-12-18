import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { matchesControlWorkspace } from "@client/lib/nicejobs-control-navigation";
import { adminJobTools, TrainingJobPostings } from "@server/views/app/nicejobs/admin-job-tools";

const summary = vi.hoisted(() => vi.fn());
const postings = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/advisor-training", () => ({ advisorTraining: { jobSummary: summary, trainingPostings: postings } }));
vi.mock("@server/services/nicejobs/participant-dashboard", () => ({
  dashboardRead: async (read: () => Promise<unknown>) => ({ status: "AVAILABLE", data: await read() }),
}));
vi.mock("@server/services/nicejobs/programme-checklist", () => ({ storedConfiguration: () => ({
  posting: { roles: [{ id: "advisor", title: "Advisor" }, { id: "mentor", title: "Mentor" }] },
}) }));
vi.mock("@server/views/app/nicejobs/advisor-training", () => ({
  AdvisorTrainingManagement: ({ job, query }: { job: { scope: { jobKey: string } }; query: { trainingTab: string } }) =>
    job.scope.jobKey + " " + query.trainingTab,
}));
vi.mock("@server/views/app/nicejobs/training-sessions", () => ({
  TrainingSessionsPanel: ({ posting, query }: { posting: { jobKey: string; versionId: string; href: string }; query: { session?: string } }) =>
    [posting.jobKey, posting.versionId, posting.href, query.session].join(" "),
}));
vi.mock("@server/views/app/nicejobs/level-admissions", () => ({ LevelAdmissionQueue: () => null, JobBonuses: () => null }));

type Args = Parameters<typeof adminJobTools>[0];
const version = { id: "v2", publishedAt: new Date(), template: { code: "JOB", status: "PUBLISHED", publishedVersionId: "v2" },
  areas: [{ divisionId: "east" }, { divisionId: "west" }] } as Args["version"];
const args: Args = {
  version, userId: "editor", base: "/admin", query: { jobKey: "JOB/mentor", section: "reviews", divisionId: "west" },
  href: changes => "/admin?" + new URLSearchParams(Object.entries(changes).filter((pair): pair is [string, string] => !!pair[1])),
};
beforeEach(() => {
  summary.mockReset().mockResolvedValue({ lessons: 2, sessions: 4, reviews: 3, admissions: 1, bonuses: 0 });
});

it("shows a role picker and links to only the selected role’s tools", async () => {
  const tools = await adminJobTools(args);
  const html = renderToStaticMarkup(tools!.controls);
  expect(summary).toHaveBeenCalledWith("editor", { versionId: "v2", jobKey: "JOB/mentor", divisionIds: ["west"] });
  expect(html).toContain("Manage Mentor");
  expect(html).toContain("4 upcoming");
  expect(html).not.toContain("trainingTab=sessions");
  expect(html).toContain("jobKey=JOB%2Fadvisor&amp;section=reviews");
  for (const key of ["lessons", "sessions", "reviews", "admissions", "bonuses"])
    expect(html).toContain("versionId=v2&amp;jobKey=JOB%2Fmentor&amp;section=" + key);
  for (const label of ["Lessons", "Live sessions", "Practice reviews", "Admission verification", "Bonus milestones"])
    expect(html).toContain(label);
});

it.each([{ section: "sessions" }, { section: "lessons", trainingTab: "sessions" }])(
  "opens a dedicated session tab from $section links and resets the selected session on role changes", async location => {
    expect(matchesControlWorkspace("Jobs", { view: "templates", label: "Job postings" }, "live sessions")).toBe(true);
    const tools = await adminJobTools({ ...args, query: { ...args.query, ...location, session: "mentor-session", after: "earlier-page" } });
    const html = renderToStaticMarkup(tools?.controls);
    expect(html).toContain("jobKey=JOB%2Fadvisor&amp;section=sessions");
    expect(html).toMatch(/<a(?=[^>]*data-tool="sessions")(?=[^>]*aria-current="page")[^>]*>/);
    expect(html).not.toMatch(/mentor-session|earlier-page|trainingTab=sessions/);
    expect(renderToStaticMarkup(tools?.panel)).toContain("JOB/mentor v2 /admin?versionId=v2&amp;jobKey=JOB%2Fmentor&amp;section=sessions mentor-session");
  },
);

it("gives trainers a scoped Job postings list without drafts or unrestricted training controls", async () => {
  postings.mockResolvedValue([{ key: "JOB/mentor", versionId: "v2", title: "Mentor", areas: ["west"], canReview: false }]);
  const render = async (jobKey?: string) => renderToStaticMarkup(await TrainingJobPostings({
    ...args, query: { divisionId: "west", jobKey, section: "reviews", trainingTab: "content" },
  }));
  const list = await render();
  expect(postings).toHaveBeenCalledWith("editor", "west");
  expect(list).toContain("Job postings");
  expect(list).toContain("view=templates&amp;divisionId=west&amp;jobKey=JOB%2Fmentor&amp;section=lessons");
  expect(list).not.toMatch(/Post a job|Drafts|Content library|Practice reviews/);
  expect(await render("OTHER/mentor")).toContain("This job is unavailable");
  const selected = await render("JOB/mentor");
  expect(selected).toContain("JOB/mentor lessons");
  expect(selected).toContain("jobKey=JOB%2Fmentor&amp;section=sessions");
  const sessions = renderToStaticMarkup(await TrainingJobPostings({
    ...args, query: { divisionId: "west", jobKey: "JOB/mentor", section: "sessions" },
  }));
  expect(sessions).toContain("JOB/mentor v2 /admin?view=templates&amp;divisionId=west&amp;jobKey=JOB%2Fmentor&amp;section=sessions");
  expect(sessions).not.toMatch(/JOB\/mentor lessons|Practice reviews|trainingTab=sessions/);
  expect(selected).not.toMatch(/Practice reviews|content-management|training-management/);
  postings.mockResolvedValue([{ key: "JOB/mentor", versionId: "v2", title: "Mentor", areas: ["west"], canReview: true }]);
  expect(await render("JOB/mentor")).toContain("JOB/mentor reviews");
});
it("keeps restricted tools out of the job and denies a direct link", async () => {
  summary.mockResolvedValue({ lessons: 2, sessions: null, reviews: null, admissions: null, bonuses: null });
  const tools = await adminJobTools(args);
  expect(renderToStaticMarkup(tools!.controls)).not.toMatch(/Live sessions|Practice reviews|Admission verification|Bonus milestones/);
  expect(renderToStaticMarkup(tools!.panel)).toContain("don’t have access");
  const denied = await adminJobTools({ ...args, query: { ...args.query, section: "sessions" } });
  expect(renderToStaticMarkup(denied?.panel)).toContain("don’t have access");
});
it("does not load a different posting, an unrelated area, or live queues on a past version", async () => {
  await adminJobTools({ ...args, query: { jobKey: "OTHER/mentor" } });
  await adminJobTools({ ...args, query: { divisionId: "different" } });
  expect(await adminJobTools({ ...args, version: { ...version, id: "v1" } })).toBeUndefined();
  expect(summary).not.toHaveBeenCalled();
});

it("links a public posting directly to its selected role’s order and deadline", async () => {
  const posting = { ...version, template: { ...version.template, visibility: "PUBLIC" as const } };
  const tools = await adminJobTools({ ...args, version: posting, canReadJobLevels: true });
  expect(renderToStaticMarkup(tools!.controls)).toContain("view=templates&amp;section=levels&amp;focusJob=JOB%2Fmentor#selected-job");
  const restricted = await adminJobTools({ ...args, version: posting, canReadJobLevels: false });
  expect(renderToStaticMarkup(restricted!.controls)).not.toContain("section=levels");
});
