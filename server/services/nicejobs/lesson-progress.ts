import { AccessError } from "@server/services/authorization/engine";
import type { NiceJobsLevelStudy, Prisma } from "@prisma/client";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { boundedRead } from "@server/services/domain/query-bounds";
import { legacyTasks } from "./advisor-lesson";
import { isOriginalGroupTask } from "./advisor-practice";

export class EarlierLevelRequired extends AccessError {}
export const lessonPageSize = 12;
export const learnerLessonOrder = [
  { jobKey: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }, { journeyLevel: { sort: "asc", nulls: "first" } },
  { createdAt: "asc" }, { id: "asc" },
] satisfies Prisma.NiceJobsAdvisorLessonOrderByWithRelationInput[];

type Attempt = { taskId: string; attempt: number; status: string; createdAt?: Date; reviewedAt?: Date | null };
type RecordOfReading = { lastOpenedAt: Date; completedAt: Date | null };

export function lessonState(tasks: { id: string }[], attempts: Attempt[], reading?: RecordOfReading) {
  const latest = new Map<string, Attempt>();
  for (const row of attempts) {
    if ((latest.get(row.taskId)?.attempt ?? 0) < row.attempt) latest.set(row.taskId, row);
  }
  // An old combined review counts once for the original prompts. Removed tasks
  // remain visible in history but cannot hold up a participant's current work.
  const required = new Set(tasks.map(task => latest.has("legacy") && isOriginalGroupTask(task.id) ? "legacy" : task.id));
  const responses = [...required].map(id => latest.get(id));
  const states = responses.map(row => row?.status);
  const approved = states.filter(status => status === "COMPLETE").length;
  const complete = states.length ? approved === states.length : !!reading?.completedAt;
  const revision = states.includes("REVISION");
  const waiting = !complete && states.every(status => status === "COMPLETE" || status === "SUBMITTED") && states.length > 0;
  return { complete, revision, waiting, started: !!reading || attempts.length > 0,
    approved, required: states.length,
    submittedAt: Math.max(0, ...responses.map(row => row?.createdAt?.getTime() ?? 0)),
    reviewedAt: Math.max(0, ...responses.map(row => row?.reviewedAt?.getTime() ?? 0)) };
}

type Lesson = ReturnType<typeof lessonState> & { id: string };
type Study = Pick<NiceJobsLevelStudy, "startedAt" | "deadlineAt" | "attempt">;
export type LessonSummary = ReturnType<typeof summarizeStudy>;
export type LevelStudy = { learning: LessonSummary; blockedBy?: string };
export const dayMs = 86_400_000;

export function summarizeLessons(lessons: Lesson[]) {
  const total = lessons.length;
  const completed = lessons.filter(lesson => lesson.complete).length;
  const waiting = lessons.filter(lesson => lesson.waiting).length;
  const revisions = lessons.filter(lesson => lesson.revision).length;
  const index = lessons.findIndex(lesson => !lesson.complete);
  const next = lessons[index];
  const unlockedIds = lessons.slice(0, index < 0 ? total : index + 1).map(row => row.id);
  const pageStart = next ? Math.floor(index / lessonPageSize) * lessonPageSize : 0;
  return { total, completed, waiting, revisions, started: lessons.some(lesson => lesson.started),
    unlockedIds, awaitingReview: !!next?.waiting, needsRevision: !!next?.revision,
    complete: total > 0 && completed === total, percent: total ? Math.floor(completed * 100 / total) : 0,
    next: next && { id: next.id, after: pageStart ? lessons[pageStart - 1].id : undefined } };
}

export function summarizeStudy(lessons: Lesson[], days: number | undefined, study?: Study, now = new Date()) {
  const summary = summarizeLessons(lessons);
  const deadline = study?.deadlineAt;
  const pendingOnly = summary.waiting > 0 && summary.completed + summary.waiting === summary.total;
  const expired = !!deadline && now >= deadline && summary.total > 0 && !summary.complete && !summary.awaitingReview;
  return { ...summary, started: summary.started || !!study, ...(expired && { completed: 0, percent: 0, waiting: 0, revisions: 0, next: undefined,
    needsRevision: false, unlockedIds: summary.unlockedIds.slice(0, 1) }),
    expired, pendingOnly, days, attempt: study?.attempt ?? 0, startedAt: study?.startedAt, deadline,
    // A limit added later must not change an untimed attempt already in progress.
    needsStart: !!days && !study && summary.total > 0 && !summary.started };
}

type Job = { code: string; roles?: { id: string }[]; areas: { divisionId: string }[] };

// Read only progress metadata across all pages. Never load response bodies, file
// contents or reviewer notes to decide whether a job is unlocked.
export async function readLessonSummaries(db: Prisma.TransactionClient, userId: string, jobs: Job[], limits: Record<string, number> = {}) {
  const keys = jobs.flatMap(job => (job.roles?.length ? job.roles.map(role => journeyJobKey(job.code, role.id)) : [job.code])
    .map(key => ({ key, areas: new Set(job.areas.map(area => area.divisionId)) })));
  if (!keys.length) return new Map<string, LessonSummary>();
  const areas = [...new Set(jobs.flatMap(job => job.areas.map(area => area.divisionId)))];
  const studies = await db.niceJobsLevelStudy.findMany({ where: { advisorId: userId, jobKey: { in: keys.map(row => row.key) } } });
  const byJob = new Map(studies.map(row => [row.jobKey, row]));
  // Shared area-wide reading remains supplemental. A different job must never
  // inherit its timer or require resubmitting an already shared response.
  const lessons = await boundedRead(take => db.niceJobsAdvisorLesson.findMany({
    where: { publication: "PUBLISHED", divisionId: { in: areas }, division: { status: "ACTIVE" }, jobKey: { in: keys.map(row => row.key) } },
    select: { id: true, divisionId: true, jobKey: true, instructions: true, practiceTasks: true,
      progress: { where: { advisorId: userId }, select: { lastOpenedAt: true, completedAt: true } },
      attempts: { where: { advisorId: userId }, select: { taskId: true, status: true, attempt: true, createdAt: true, reviewedAt: true },
        orderBy: { attempt: "desc" }, distinct: ["lessonId", "taskId"] } },
    orderBy: learnerLessonOrder, take,
  }));
  const groups = new Map(keys.map(({ key, areas }) => [key, { areas, lessons: [] as Lesson[], study: byJob.get(key), availableAt: 0, inOrder: true }]));
  for (const row of lessons) {
    if (!row.jobKey) continue;
    const group = groups.get(row.jobKey);
    if (!group?.areas.has(row.divisionId)) continue;
    const tasks = row.practiceTasks === null ? legacyTasks(row.instructions) : row.practiceTasks as { id: string }[];
    const study = group.study;
    const current = (date: Date) => (!study || study.attempt === 1 || date >= study.startedAt) &&
      (!study?.deadlineAt || date < study.deadlineAt);
    const reading = row.progress[0];
    const state = lessonState(tasks, row.attempts.filter(item => current(item.createdAt)), reading && current(reading.lastOpenedAt)
        ? { ...reading, completedAt: reading.completedAt && current(reading.completedAt) ? reading.completedAt : null } : undefined);
    group.lessons.push({ id: row.id, ...state });
    group.inOrder &&= state.complete;
    // Waiting for approval prevents opening the next lesson. Credit only the
    // interval after all required tasks were sent, once approved. Recompute
    // from the stored deadline so refreshing never adds time a second time.
    if (study?.deadlineAt && group.inOrder && state.submittedAt) {
      const from = Math.max(state.submittedAt, group.availableAt, study.startedAt.getTime());
      const delay = Math.max(0, state.reviewedAt - from);
      group.study = { ...study, deadlineAt: new Date(study.deadlineAt.getTime() + delay) };
      group.availableAt = Math.max(group.availableAt, state.reviewedAt);
    }
  }
  return new Map([...groups].map(([key, group]) => [key, summarizeStudy(group.lessons, limits[key], group.study)]));
}

// Empty jobs have no lesson requirement and earn no completion credit. A full
// posting with no place for this learner must not strand the rest of the path.
export function sequenceStudies(order: string[], summaries: Map<string, LessonSummary>, unavailable: Set<string>) {
  const result = new Map<string, LevelStudy>();
  let blockedBy: string | undefined;
  for (const key of order) {
    const learning = summaries.get(key);
    if (!learning) continue;
    result.set(key, { learning, blockedBy });
    if (!blockedBy && learning.total && !learning.complete && !unavailable.has(key)) blockedBy = key;
  }
  return result;
}
