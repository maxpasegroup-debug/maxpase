BEGIN;

-- Lessons created before task IDs are decoded from their original instructions until edited.
ALTER TABLE "NiceJobsAdvisorLesson" ADD COLUMN "practiceTasks" JSONB;
ALTER TABLE "NiceJobsAdvisorPractice"
  ADD COLUMN "taskId" TEXT NOT NULL DEFAULT 'legacy',
  ADD COLUMN "taskNumber" INTEGER CHECK ("taskNumber" > 0);
ALTER TABLE "NiceJobsAdvisorPractice" ALTER COLUMN "taskId" DROP DEFAULT;

-- A combined answer stays one reviewable record with its existing snapshot and feedback.
CREATE UNIQUE INDEX "NiceJobsAdvisorPractice_task_attempt_key"
  ON "NiceJobsAdvisorPractice" ("lessonId", "advisorId", "taskId", "attempt");
DROP INDEX "NiceJobsAdvisorPractice_lessonId_advisorId_attempt_key";

COMMIT;
