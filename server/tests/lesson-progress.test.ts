import { expect, it } from "vitest";
import { lessonState, readLessonSummaries, sequenceStudies, summarizeStudy } from "@server/services/nicejobs/lesson-progress";
import { participantPractice, practiceRevision } from "@server/services/nicejobs/advisor-practice";

const deadlineAt = new Date("2026-12-18T10:00:00Z");
const startedAt = new Date("2026-12-16T10:00:00Z");
const timed = { attempt: 1, startedAt, deadlineAt };
const task = (taskId: string, status: string, attempt = 1) => ({ taskId, status, attempt });
const reading = (id: string, completedAt: Date | null = null) => ({ id, ...lessonState([], [], { lastOpenedAt: startedAt, completedAt }) });
const submission = (status: string) => ({ id: "practical", ...lessonState([{ id: "pitch" }], [task("pitch", status)]) });

it("requires approval of each current task, including the latest revision", () => {
  const required = [{ id: "pitch" }, { id: "demo" }];
  const attempts = [task("pitch", "COMPLETE"), task("demo", "REVISION"), task("removed", "SUBMITTED")];
  expect(lessonState(required, attempts, { lastOpenedAt: startedAt, completedAt: startedAt }))
    .toMatchObject({ complete: false, approved: 1, required: 2, revision: true, waiting: false });
  expect(lessonState(required, [task("demo", "SUBMITTED", 2), ...attempts])).toMatchObject({ waiting: true, revision: false });
  expect(lessonState(required, [...attempts, task("demo", "COMPLETE", 2)])).toMatchObject({ complete: true, approved: 2 });
  expect(lessonState(required, [task("pitch", "SUBMITTED")]).waiting).toBe(false);
});

it("retains approvals for legacy combined prompts without approving newly added tasks", () => {
  const initial = [{ id: "initial-1" }, { id: "initial-2" }];
  const old = [task("legacy", "COMPLETE")];
  expect(lessonState(initial, old).complete).toBe(true);
  expect(lessonState([...initial, { id: "new" }], old).complete).toBe(false);
});

it("starts only on an explicit start and resets partial work at the exact deadline", () => {
  const rows = [reading("intro", startedAt), reading("work")];
  expect(summarizeStudy([{ id: "intro", ...lessonState([], []) }], 2)).toMatchObject({ needsStart: true, started: false, expired: false });
  expect(summarizeStudy(rows, 2, timed, new Date(+deadlineAt - 1))).toMatchObject({ expired: false, percent: 50 });
  expect(summarizeStudy(rows, 2, timed, deadlineAt)).toMatchObject({ expired: true, percent: 0, completed: 0, next: undefined });
  expect(summarizeStudy(rows, 2).needsStart).toBe(false);
  expect(summarizeStudy(rows, undefined)).toMatchObject({ expired: false, needsStart: false, percent: 50 });
});

it("waits for on-time reviews, credits later approvals and resets if more work is required", () => {
  const later = new Date(+deadlineAt + 3600000);
  const study = (status: string) => summarizeStudy([reading("intro", startedAt), submission(status)], 2, timed, later);
  expect(study("SUBMITTED")).toMatchObject({ pendingOnly: true, complete: false, expired: false, percent: 50 });
  expect(study("COMPLETE")).toMatchObject({ pendingOnly: false, complete: true, expired: false, percent: 100 });
  expect(study("REVISION")).toMatchObject({ expired: true, percent: 0 });
  expect(summarizeStudy([reading("intro"), submission("SUBMITTED")], 2, timed, later).expired).toBe(true);
});

it("blocks the next job until the previous lessons are complete, skipping empty and unavailable jobs", () => {
  const order = ["empty", "full", "advisor", "tutor", "lead"];
  const summaries = new Map(order.map(key => [key, summarizeStudy(key === "empty" ? [] : [reading("intro")], undefined)]));
  const path = () => sequenceStudies(order, summaries, new Set(["full"]));
  expect(path().get("empty")?.learning.complete).toBe(false);
  expect(path().get("advisor")?.blockedBy).toBeUndefined();
  expect(path().get("lead")?.blockedBy).toBe("advisor");
  summaries.set("advisor", summarizeStudy([submission("SUBMITTED")], 2, timed, deadlineAt));
  expect(path().get("tutor")?.blockedBy).toBe("advisor");
  summaries.set("advisor", summarizeStudy([submission("COMPLETE")], 2, timed, deadlineAt));
  expect(path().get("tutor")?.blockedBy).toBeUndefined();
  expect(path().get("lead")?.blockedBy).toBe("tutor");
});

it("resumes at the first unfinished lesson, including across page boundaries", () => {
  const lessons = Array.from({ length: 15 }, (_, i) => reading("reading-" + i, startedAt));
  lessons[14] = reading("recent");
  expect(summarizeStudy(lessons, undefined).next).toEqual({ id: "recent", after: "reading-11" });
  lessons[2] = submission("REVISION");
  expect(summarizeStudy(lessons, undefined).next).toEqual({ id: "practical", after: undefined });
  lessons[1] = reading("first unfinished");
  expect(summarizeStudy(lessons, undefined)).toMatchObject({
    next: { id: "first unfinished" }, needsRevision: false, unlockedIds: ["reading-0", "first unfinished"],
  });
});

it("keeps later lessons locked during review or revision and unlocks only one after approval", () => {
  const path = (status: string) => summarizeStudy([reading("intro", startedAt), submission(status),
    reading("next"), reading("last")], 2, timed, startedAt);
  expect(path("SUBMITTED")).toMatchObject({ awaitingReview: true, pendingOnly: false, unlockedIds: ["intro", "practical"] });
  expect(path("REVISION")).toMatchObject({ needsRevision: true, unlockedIds: ["intro", "practical"] });
  expect(path("COMPLETE").unlockedIds).toEqual(["intro", "practical", "next"]);
  expect(summarizeStudy([reading("intro", startedAt), reading("next")], 2, timed, deadlineAt).unlockedIds).toEqual(["intro"]);
});

it("credits only the review interval after the final required response and honors the resulting deadline", async () => {
  const epoch = Date.now();
  const sent = new Date(epoch - 7200000);
  const reviewed = new Date(epoch - 1800000);
  const original = new Date(epoch - 3600000);
  const rows = [
    { taskId: "a", status: "COMPLETE", attempt: 1, createdAt: new Date(+sent - 5000), reviewedAt: sent },
    { taskId: "b", status: "SUBMITTED", attempt: 1, createdAt: sent, reviewedAt: null as Date | null },
  ];
  const first = { divisionId: "area", jobKey: "job", id: "first", practiceTasks: [{ id: "a" }, { id: "b" }], attempts: rows, progress: [] };
  const last = { ...first, id: "last", practiceTasks: [], attempts: [], progress: [] as { lastOpenedAt: Date; completedAt: Date }[] };
  const db = {
    niceJobsLevelStudy: { findMany: async () => [{ jobKey: "job", attempt: 1, startedAt: new Date(epoch - 86400000), deadlineAt: original }] },
    niceJobsAdvisorLesson: { findMany: async () => [first, last] },
  } as unknown as Parameters<typeof readLessonSummaries>[0];
  const current = async () => (await readLessonSummaries(db, "user", [{ code: "job", areas: [{ divisionId: "area" }] }])).get("job");
  expect(await current()).toMatchObject({ awaitingReview: true, expired: false, unlockedIds: ["first"] });
  rows[1].status = "COMPLETE";
  rows[1].reviewedAt = reviewed;
  expect(await current()).toMatchObject({ expired: false, deadline: new Date(epoch + 1800000), unlockedIds: ["first", "last"] });
  last.progress.push({ lastOpenedAt: new Date(epoch), completedAt: new Date(epoch) });
  expect(await current()).toMatchObject({ complete: true, deadline: new Date(epoch + 1800000) });
});

it("carries feedback through a restart while the active prompt and form belong to the new attempt", () => {
  const previous = { id: "response", taskId: "pitch", taskNumber: 1, attempt: 1, status: "COMPLETE" as const,
    instructionsSnapshot: "Old prompt", allowedTypesSnapshot: ["text"], submittedTypes: ["text"], files: [],
    feedback: "Good work", response: "Old answer", createdAt: new Date(+startedAt - 10) };
  const [card] = participantPractice([{ id: "pitch", prompt: "New prompt", submissionTypes: ["text"] }], [previous], { attempt: 2, startedAt });
  expect(card).toMatchObject({ latest: undefined, original: "New prompt", nextAttempt: 2, responses: [], previousResponses: [previous] });
  expect(card.revision).not.toEqual(practiceRevision("pitch", "New prompt"));
});
