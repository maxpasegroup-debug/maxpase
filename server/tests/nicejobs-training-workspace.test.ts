import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdvisorTrainingManagement } from "@server/views/app/nicejobs/advisor-training";

const lessonPage = vi.hoisted(() => vi.fn());
const sessionsPage = vi.hoisted(() => vi.fn());
const sessionDetail = vi.hoisted(() => vi.fn());
const programmes = vi.hoisted(() => vi.fn());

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
    versionId: null, title: "Orientation live session", description: "Meet the team.",
    facilitator: "Programme team", startsAt: new Date("2026-12-10T04:30:00Z"), endsAt: new Date("2026-12-10T05:30:00Z"),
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
  sessionsPage.mockResolvedValue({ rows: [session()], next: null, canManage: true, areas: [{ id: "division", name: "Skill City" }], versions: [] });
  sessionDetail.mockResolvedValue(null);
  programmes.mockResolvedValue({ rows: [contentRow()], next: null });
}

async function render(query: Record<string, string>) {
  setup();
  return renderToStaticMarkup(await AdvisorTrainingManagement({ ...props, query }));
}

describe("consolidated admin training workspace", () => {
  it("lets an admin assign resources without a practice task to a job in the chosen area or to everyone there", async () => {
    const html = await render({ trainingTab: "create" });
    for (const label of ["Job type", "General training", "Programme Counsellor", "Practice task (optional)"]) expect(html).toContain(label);
    expect(html).not.toContain("Other division tutor");
  });
  it("opens the selected job’s level picker from Journey and missions", async () => {
    const html = await render({ trainingTab: "create", jobKey: "posting/counsellor" });
    expect(html).toContain("Job journey level");
    expect(html).toContain("Level 1 · Admissions");
    expect(html).toContain("Add level 2");
    expect(html).not.toContain("Other area induction");
  });
  it("shows a single training workspace with content, sessions, lessons and reviews", async () => {
    const html = await render({ view: "training-management" });
    expect(html).toContain(">Training<");
    expect(html).toContain("Programme content");
    expect(html).toContain("Live sessions");
    expect(html).toContain("Assigned lessons");
    expect(html).toContain("Practice reviews");
    expect(html.split("trainingTab=content")).toHaveLength(2);
  });

  it("renders live sessions inside the same workspace", async () => {
    const html = await render({ view: "training-management", trainingTab: "sessions" });
    expect(html).toContain("Live training sessions");
    expect(html).toContain("Schedule session");
    expect(html).toContain("Orientation live session");
    expect(html).toContain("Programme content");
    expect(html).not.toContain("Training summary");
  });

  it("renders programme content inside the same workspace", async () => {
    const html = await render({ view: "training-management", trainingTab: "content" });
    expect(html).toContain("Training summary");
    expect(html).toContain("Complete schedule");
    expect(html).toContain('aria-label="Training by opportunity version"');
    expect(html).toContain("versionId=version&amp;section=setup#saved-settings");
    expect(html).toContain("Review training for Academic Advisor, version 4");
    expect(html).toContain("Live sessions");
    expect(html).not.toContain("Live training sessions");
  });
});

it("opens the training editor for a draft directly from programme content", async () => {
  setup();
  programmes.mockResolvedValue({ rows: [{ ...contentRow(), draft: true, status: "DRAFT" }], next: null });
  const html = renderToStaticMarkup(await AdvisorTrainingManagement({ ...props, query: { view: "training-management", trainingTab: "content" } }));
  expect(html).toContain("versionId=version&amp;section=setup&amp;editor=training-setup#training-setup");
});
