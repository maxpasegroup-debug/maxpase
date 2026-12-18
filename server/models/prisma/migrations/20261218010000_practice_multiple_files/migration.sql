BEGIN;

-- Keep old attachments in the same order in which they were displayed.
ALTER TABLE "NiceJobsAdvisorPracticeFile" ADD COLUMN "position" INTEGER;
WITH ordered AS (
  SELECT "fileId", row_number() OVER (PARTITION BY "attemptId" ORDER BY "submissionType", "fileId") - 1 AS position
  FROM "NiceJobsAdvisorPracticeFile"
)
UPDATE "NiceJobsAdvisorPracticeFile" AS f SET "position" = ordered.position
FROM ordered WHERE ordered."fileId" = f."fileId";

ALTER TABLE "NiceJobsAdvisorPracticeFile" ALTER COLUMN "position" SET NOT NULL;
CREATE UNIQUE INDEX "NiceJobsAdvisorPracticeFile_attemptId_position_key"
  ON "NiceJobsAdvisorPracticeFile" ("attemptId", "position");
DROP INDEX "NiceJobsAdvisorPracticeFile_attemptId_submissionType_key";

COMMIT;
