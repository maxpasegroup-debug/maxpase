import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatPracticeTasks, legacyTasks, practiceTasks } from "@server/services/nicejobs/advisor-lesson";
import { participantPractice } from "@server/services/nicejobs/advisor-practice";
import { TrainingSessionsPanel } from "@server/views/app/nicejobs/training-sessions";
import { AdvisorTrainingManagement } from "@server/views/app/nicejobs/advisor-training";

const lessonPage = vi.hoisted(() => vi.fn());
const sessionsPage = vi.hoisted(() => vi.fn());
const sessionDetail = vi.hoisted(() => vi.fn());
const programmes = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", async importOriginal => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@server/services/nicejobs/advisor-training", () => ({
  advisorTraining: { management: lessonPage, assigned: vi.fn() },
}));
vi.mock("@server/services/nicejobs/training-sessions", () => ({
  trainingSessions: { management: sessionsPage, detail: sessionDetail, upcoming: vi.fn(), save: vi.fn(), cancel: vi.fn() },
}));
vi.mock("@server/services/nicejobs/control-panel", () => ({
  niceJobsControlPanel: { programmes },
}));
vi.mock("@server/view-actions/ssr-function", () => ({
  saveAdvisorTraining: vi.fn(), saveTrainingSession: vi.fn(),
}));

const props = {
  userId: "director", base: "/sites/jobs/admin", realm: "jobs",
  adminViews: ["onboarding", "my-reviews", "training-management", "applications"],
};

function session() {
  return {
    id: "11111111-1111-4111-8111-111111111111", revision: 0, divisionId: "division",
    versionId: "v1", jobKey: "posting/counsellor", title: "Orientation live session", description: "Meet the team.",
    facilitator: "Programme team", startsAt: new Date("2099-12-10T04:30:00Z"), endsAt: new Date("2099-12-10T05:30:00Z"),
    timezone: "Asia/Kolkata", location: "Room 2", joinUrl: null, capacity: 20, status: "SCHEDULED",
    division: { name: "Skill City" }, version: null,
  };
}

function contentRow() {
  return {
    id: "version", title: "Academic Advisor", number: 4, code: "JOB-001", status: "PUBLISHED", draft: false,
    lessons: 12, activities: 30, modules: 3, stages: 4, curriculum: true, curriculumIssues: 0,
    readiness: true, durationDays: 30,
  };
}

function setup() {
  lessonPage.mockResolvedValue({ areas: [{ id: "division", name: "Skill City" }],
    jobs: [{ key: "posting/counsellor", title: "Programme Counsellor", areas: ["division"] },
      { key: "posting/tutor", title: "Other division tutor", areas: ["other"] }],
    levels: [
      { divisionId: "division", jobKey: "posting/counsellor", position: 1, title: "Admissions" },
      { divisionId: "other", jobKey: "posting/counsellor", position: 1, title: "Other area induction" },
    ], canReview: true, lessons: [], pending: [], next: null });
  sessionsPage.mockResolvedValue({ rows: [session()], next: null, canManage: true, areas: [{ id: "division", name: "Skill City" }] });
  sessionDetail.mockResolvedValue(null);
  programmes.mockResolvedValue({ rows: [contentRow()], next: null });
}

async function render(query: Record<string, string>) {
  setup();
  return renderToStaticMarkup(await AdvisorTrainingManagement({ ...props, query }));
}

describe("consolidated admin training workspace", () => {
  it("keeps the selected job fixed through lesson creation, review filters, and search", async () => {
    setup();
    const job = { versionId: "v1", scope: { jobKey: "posting/counsellor", divisionIds: ["division"] }, published: true,
      title: "Programme Counsellor", href: (section: string) =>
        "/sites/jobs/admin?view=templates&versionId=v1&jobKey=posting%2Fcounsellor&section=" + section };
    const show = async (trainingTab: string) => renderToStaticMarkup(await AdvisorTrainingManagement({
      ...props, job, query: { trainingTab, reviewSearch: "Meera" },
    }));
    const list = await show("lessons");
    expect(list).toContain("section=lessons&amp;trainingTab=create");
    expect(list).not.toMatch(/Live sessions|trainingTab=sessions/);
    const posting = { ...job.scope, title: job.title, versionId: job.versionId, href: job.href("sessions") };
    const showSession = async (query: Record<string, string>) => renderToStaticMarkup(await TrainingSessionsPanel({
      userId: props.userId, query, posting,
    }));
    const scheduled = await showSession({});
    expect(scheduled).toContain("section=sessions&amp;session=new");
    expect(scheduled).toContain("section=sessions&amp;session=" + session().id);
    expect(scheduled).not.toMatch(/Back to lessons|trainingTab=sessions|section=lessons/);
    expect(scheduled).not.toContain("view=training-management");
    expect(scheduled).toContain("Live sessions · Programme Counsellor");
    expect(scheduled).not.toContain("all roles");
    expect(scheduled).toContain('name="operation" value="cancel"');
    expect(scheduled).toContain('name="jobKey" value="posting/counsellor"');
    expect(sessionsPage).toHaveBeenLastCalledWith("director", undefined, undefined,
      expect.objectContaining({ versionId: "v1", jobKey: job.scope.jobKey, divisionIds: ["division"] }));
    const sessionForm = await showSession({ session: "new", versionId: "other", jobKey: "posting/tutor" });
    expect(sessionForm).toContain("section=sessions");
    expect(sessionForm).not.toContain("section=lessons");
    expect(sessionForm).toContain('name="versionId" value="v1"');
    expect(sessionForm).toContain('name="jobKey" value="posting/counsellor"');
    expect(sessionForm).not.toMatch(/All assigned training in this area|posting\/tutor/);
    sessionDetail.mockResolvedValueOnce(session());
    const edit = await showSession({ session: session().id });
    expect(sessionDetail).toHaveBeenCalledWith("director", session().id, expect.objectContaining({ jobKey: job.scope.jobKey }));
    expect(edit).toContain('name="operation" value="update"');
    expect(edit).toContain('name="jobKey" value="posting/counsellor"');
    const create = await show("create");
    expect(create).toContain('name="jobKey" value="posting/counsellor"');
    expect(create).toContain("Programme Counsellor");
    expect(create).not.toMatch(/Other division tutor|Job journey level|Choose a job or general training|name="journeyLevel"/);
    const reviews = await show("reviews");
    expect(reviews).toContain('name="view" value="templates"');
    expect(reviews).toContain('name="versionId" value="v1"');
    expect(reviews).toContain('name="jobKey" value="posting/counsellor"');
    expect(reviews).toContain('section=reviews&amp;reviewStatus=ALL&amp;reviewSearch=Meera');
    expect(lessonPage).toHaveBeenLastCalledWith("director", undefined, undefined, false,
      { search: "Meera", after: undefined, status: "SUBMITTED" }, job.scope);
    const shared = renderToStaticMarkup(await AdvisorTrainingManagement({
      ...props, adminViews: ["training-management", "templates"], query: { trainingTab: "lessons" },
    }));
    expect(lessonPage).toHaveBeenLastCalledWith("director", undefined, undefined, false, undefined, "general");
    expect(shared).toContain("Job postings");
    expect(shared).not.toContain("Assigned lessons");
  });

  it("lets an admin assign resources without a practice task to a job in the chosen area or to everyone there", async () => {
    const html = await render({ trainingTab: "create" });
    for (const label of ["Job type", "General training", "Programme Counsellor", "Practice task (optional)",
      "Add practice task", "Attach a file", "Add reading", "Add resource link"]) expect(html).toContain(label);
    expect(html).not.toContain("Other division tutor");
  });
  it("reads numbered tasks from older lessons and preserves single prompts", () => {
    expect(formatPracticeTasks([" "])).toBe("");
    expect(formatPracticeTasks([" Write a greeting. "])).toBe("Write a greeting.");
    expect(formatPracticeTasks(["Write a greeting.", "Ask a question."])).toBe("1. Write a greeting.\n\n2. Ask a question.");
    expect(practiceTasks("One paragraph.\n\nAnother paragraph.")).toEqual(["One paragraph.\n\nAnother paragraph."]);
    expect(practiceTasks("1. Introduce yourself.\n\n2. Ask a question.")).toEqual(["Introduce yourself.", "Ask a question."]);
    expect(practiceTasks("1. First\r\n\r\n2. Second")).toEqual(["First", "Second"]);
  });
  it("preserves earlier combined answers once and offers separate tasks to new participants", () => {
    const instructionsSnapshot = "1. Say hello.\n\n2. Ask a question.";
    const tasks = legacyTasks(instructionsSnapshot);
    const fresh = participantPractice(tasks, []);
    expect(fresh.map(task => task.original)).toEqual(["Say hello.", "Ask a question."]);
    expect(fresh[0].revision).not.toBe(fresh[1].revision);
    const answer = { submittedTypes: ["text"], allowedTypesSnapshot: ["text"], files: [], taskId: "legacy", taskNumber: null, id: "old", instructionsSnapshot,
      response: "Hi! What do you want to learn?", attempt: 1, feedback: "Good.", status: "COMPLETE" };
    const existing = participantPractice([...tasks, { id: "new", prompt: "Arrange a call.", submissionTypes: ["text"] }], [answer]);
    expect(existing).toHaveLength(2);
    expect(existing.find(task => task.id === "legacy")?.responses).toEqual([answer]);
    expect(existing.find(task => task.id === "new")?.responses).toEqual([]);
  });
  it("keeps practice editable and shows the original prompts when reviewing a submission", async () => {
    setup();
    const lesson = { id: "selected", revision: "revision", title: "First call", divisionId: "division", division: { name: "Skill City" },
      jobTitle: "Advisor", practiceTasks: [{ id: "a", prompt: "Introduce yourself.", submissionTypes: ["text", "video"] }, { id: "b", prompt: "Ask a question.", submissionTypes: ["audio"] }],
      resources: [{ kind: "text", title: "Script", value: "Start with a greeting." }] };
    const page = { lessons: [lesson], areas: [{ id: "division", name: "Skill City" }], canReview: true,
      pending: [{ id: "response", taskNumber: 1, attempt: 1, lesson, advisor: { person: { displayName: "Learner" } },
        instructionsSnapshot: "Greet a student.", response: "Good morning!" },
        { id: "another-response", taskNumber: 2, attempt: 1, lesson, advisor: { person: { displayName: "Learner" } },
          instructionsSnapshot: "Ask about their goals.", response: "Here is my question.", files: [
            { fileId: "private", filename: "question.mp3", mime: "audio/mpeg" },
            { fileId: "second", filename: "goals.pdf", mime: "application/pdf" },
            { fileId: "third", filename: "example.mp3", mime: "audio/mpeg" }] }] };
    lessonPage.mockResolvedValue(page);
    const show = async (query: Record<string, string>) => renderToStaticMarkup(await AdvisorTrainingManagement({ ...props, query }));
    expect(await show({ lessonAfter: "cursor" })).toContain("lessonAfter=cursor&amp;editLesson=selected");
    const edit = await show({ editLesson: "selected" });
    for (const label of ["Practice task 1", "Practice task 2", "Start with a greeting.", "Save lesson content"]) expect(edit).toContain(label);
    expect(edit).not.toMatch(/Training audience|Publish and assign/);
    expect(edit).toContain("Add practice task");
    expect(edit).toContain("Allowed formats for task 1");
    expect(edit).toContain("Allowed formats for task 2");
    expect(edit).toContain("Participants can combine allowed formats and attach multiple files of each type.");
    const formatInputs = [...edit.matchAll(/<input[^>]+type="checkbox"[^>]*>/g)].map(match => match[0]);
    expect(formatInputs).toHaveLength(10);
    expect(formatInputs.filter(input => input.includes("checked")).map(input => input.match(/value="(.*?)"/)?.[1])).toEqual(["text", "video", "audio"]);
    expect(edit).toContain("MP3, WAV or M4A");
    expect(edit).toContain("Remove practice task 1");
    expect(edit).toContain("Existing submissions and revisions keep their original tasks.");
    const review = await show({ trainingTab: "reviews" });
    expect(review).toContain("Greet a student.");
    expect(review).toContain("Good morning!");
    expect(review).not.toContain("Introduce yourself.");
    expect(review).toContain("First call · Task 1 · Learner");
    expect(review).toContain("First call · Task 2 · Learner");
    expect(review).toContain("Here is my question.");
    expect(review).toContain('aria-label="Preview goals.pdf"');
    expect(review).toContain('aria-label="Preview question.mp3"');
    expect(review).toContain('aria-label="Preview example.mp3"');
    expect(review).toContain('/sites/jobs/admin/content/second?practiceAttempt=another-response');
    expect(review).not.toContain("previewPage=");
    expect(review).toContain("Download goals.pdf");
    expect(review).toContain("second?practiceAttempt=another-response");
    expect(review).toContain("Download question.mp3");
    expect(review).toContain("Download example.mp3");
    expect(review).toContain("third?practiceAttempt=another-response");
    expect(review).toContain("File 3 of 3");
    expect(review).toContain("private?practiceAttempt=another-response");
    expect(review.match(/Mark complete/g)).toHaveLength(2);
    expect(review).toContain('name="id" value="response"');
    expect(review).toContain('name="id" value="another-response"');
    lessonPage.mockResolvedValue({ ...page, areas: [] });
    expect(await show({ editLesson: "selected" })).not.toContain("Save lesson content");
  });
  it("opens the selected job’s level picker from Journey and missions", async () => {
    const html = await render({ trainingTab: "create", jobKey: "posting/counsellor" });
    expect(html).toContain("Job journey level");
    expect(html).toContain("Level 1 · Admissions");
    expect(html).toContain("Add level 2");
    expect(html).not.toContain("Other area induction");
  });
  it("keeps live sessions out of the general training workspace", async () => {
    const html = await render({ view: "training-management" });
    expect(html).toContain(">Training<");
    expect(html).toContain("Programme content");
    expect(html).not.toContain("Live sessions");
    expect(html).toContain("Assigned lessons");
    expect(html).toContain("Practice reviews");
    expect(html.split("trainingTab=content")).toHaveLength(2);
  });

  it("does not load any sessions through an old unscoped link", async () => {
    sessionsPage.mockClear();
    sessionDetail.mockClear();
    const html = await render({ view: "training-management", trainingTab: "sessions", session: session().id });
    expect(html).not.toMatch(/Live sessions|Schedule session|Orientation live session/);
    expect(sessionsPage).not.toHaveBeenCalled();
    expect(sessionDetail).not.toHaveBeenCalled();
  });

  it("renders programme content inside the same workspace", async () => {
    const html = await render({ view: "training-management", trainingTab: "content" });
    expect(html).toContain("Training summary");
    expect(html).toContain("Complete schedule");
    expect(html).toContain('aria-label="Training by opportunity version"');
    expect(html).toContain("versionId=version&amp;section=setup#saved-settings");
    expect(html).toContain("Review training for Academic Advisor, version 4");
    expect(html).not.toContain("Live sessions");
  });
});

it("opens the training editor for a draft directly from programme content", async () => {
  setup();
  programmes.mockResolvedValue({ rows: [{ ...contentRow(), draft: true, status: "DRAFT" }], next: null });
  const html = renderToStaticMarkup(await AdvisorTrainingManagement({ ...props, query: { view: "training-management", trainingTab: "content" } }));
  expect(html).toContain("versionId=version&amp;section=setup&amp;editor=training-setup#training-setup");
});
