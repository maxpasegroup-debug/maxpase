ALTER TABLE "Task" ADD COLUMN "isLevelTraining" BOOLEAN NOT NULL DEFAULT false;

-- Earlier starter jobs carry this discriminator in their serialized metadata.
UPDATE "Task" SET "isLevelTraining" = true
WHERE "niceJobsAssignmentId" IS NOT NULL
  AND "metadata" LIKE '{"kind":"NICEJOBS_SMALL_JOB",%';
