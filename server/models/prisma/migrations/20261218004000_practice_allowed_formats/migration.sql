BEGIN;

-- Previous attempts had exactly one permitted format.
ALTER TABLE "NiceJobsAdvisorPractice" ADD COLUMN "allowedTypesSnapshot" TEXT[];
UPDATE "NiceJobsAdvisorPractice" SET "allowedTypesSnapshot" = ARRAY["submissionType"];
ALTER TABLE "NiceJobsAdvisorPractice"
  ALTER COLUMN "allowedTypesSnapshot" SET NOT NULL,
  ADD CONSTRAINT "NiceJobsAdvisorPractice_allowed_formats" CHECK (
    cardinality("allowedTypesSnapshot") BETWEEN 1 AND 5
    AND "allowedTypesSnapshot" <@ ARRAY['text', 'image', 'audio', 'video', 'document']::TEXT[]
    AND "submissionType" = ANY ("allowedTypesSnapshot")
  );

COMMIT;
