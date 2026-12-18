import { createHash } from "node:crypto";
import type { NiceJobsAdvisorPractice, NiceJobsAdvisorPracticeFile } from "@prisma/client";
import { orderedFormats, type PracticeTask, type SubmissionType } from "./advisor-lesson";

export function practiceRevision(taskId: string, prompt: string, allowed: SubmissionType[] = ["text"], cycle = 1) {
  const types = orderedFormats(allowed);
  // Keep the original fingerprints for existing single-format tasks.
  const formats = types.length === 1 && types[0] === "text" ? [] : types;
  return createHash("sha256").update(JSON.stringify([taskId, prompt, ...formats, ...(cycle > 1 ? [cycle] : [])])).digest("hex");
}

// Never split a historical combined answer into several apparent submissions.
export function isOriginalGroupTask(taskId: string) {
  return taskId.startsWith("initial-");
}

type Attempt = Pick<NiceJobsAdvisorPractice, "id" | "taskId" | "taskNumber" | "instructionsSnapshot" |
  "attempt" | "status" | "response" | "feedback" | "submittedTypes" | "allowedTypesSnapshot"> & {
    createdAt?: Date;
    files: Pick<NiceJobsAdvisorPracticeFile, "fileId" | "filename" | "mime" | "submissionType">[];
  };

export function participantPractice(tasks: PracticeTask[], attempts: Attempt[], study?: { attempt: number; startedAt?: Date }) {
  const history = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    const rows = history.get(attempt.taskId) ?? [];
    rows.push(attempt);
    history.set(attempt.taskId, rows);
  }
  const currentRun = (row: Attempt) => !study?.startedAt || study.attempt <= 1 || !!row.createdAt && row.createdAt >= study.startedAt;
  const hasLegacy = history.get("legacy")?.some(currentRun);
  const entries: { id: string; number: number | null; prompt: string | null; submissionTypes?: SubmissionType[] }[] = tasks
    .map((task, index) => ({ ...task, number: index + 1 }))
    .filter(task => !hasLegacy || !isOriginalGroupTask(task.id));
  const active = new Set(entries.map(task => task.id));
  for (const [id, rows] of history) {
    if (!active.has(id)) entries.push({ id, number: rows[0].taskNumber, prompt: null });
  }
  return entries.map(({ id, number, prompt, submissionTypes: currentTypes = ["text"] }) => {
    const responses = history.get(id) ?? [];
    const currentResponses = responses.filter(currentRun);
    const latest = currentResponses[0];
    const original = latest?.instructionsSnapshot ?? prompt ?? responses[0]?.instructionsSnapshot ?? "";
    const allowedTypes = latest ? orderedFormats(latest.allowedTypesSnapshot ?? latest.submittedTypes ?? ["text"]) : currentTypes;
    return { id, number, original, current: prompt, responses: currentResponses, latest, allowedTypes, currentTypes,
      previousResponses: responses.filter(row => !currentRun(row)), nextAttempt: (responses[0]?.attempt ?? 0) + 1,
      revision: practiceRevision(id, original, allowedTypes, study?.attempt) };
  });
}
