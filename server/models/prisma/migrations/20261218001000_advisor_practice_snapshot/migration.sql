BEGIN;

ALTER TABLE "NiceJobsAdvisorPractice" ADD COLUMN "instructionsSnapshot" TEXT;

-- Prior to this migration a lesson's prompts could not change after the first response.
UPDATE "NiceJobsAdvisorPractice" AS practice
SET "instructionsSnapshot" = lesson."instructions"
FROM "NiceJobsAdvisorLesson" AS lesson
WHERE lesson."id" = practice."lessonId";

ALTER TABLE "NiceJobsAdvisorPractice" ALTER COLUMN "instructionsSnapshot" SET NOT NULL;

COMMIT;
