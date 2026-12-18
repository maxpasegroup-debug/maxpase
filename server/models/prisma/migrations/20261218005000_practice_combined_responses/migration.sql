BEGIN;

-- Preserve the attempt, review, private storage key and download URL of every existing response.
CREATE TABLE "NiceJobsAdvisorPracticeFile" (
  "fileId" TEXT PRIMARY KEY,
  "attemptId" TEXT NOT NULL REFERENCES "NiceJobsAdvisorPractice"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "submissionType" TEXT NOT NULL CHECK ("submissionType" IN ('image', 'audio', 'video', 'document')),
  "filename" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL CHECK ("bytes" > 0),
  "digest" TEXT NOT NULL
);
CREATE UNIQUE INDEX "NiceJobsAdvisorPracticeFile_attemptId_submissionType_key"
  ON "NiceJobsAdvisorPracticeFile" ("attemptId", "submissionType");

ALTER TABLE "NiceJobsAdvisorPractice" ADD COLUMN "submittedTypes" TEXT[];
UPDATE "NiceJobsAdvisorPractice" SET "submittedTypes" = ARRAY["submissionType"];
INSERT INTO "NiceJobsAdvisorPracticeFile" ("fileId", "attemptId", "submissionType", "filename", "mime", "bytes", "digest")
  SELECT "fileId", "id", "submissionType", "filename", "mime", "bytes", "digest"
  FROM "NiceJobsAdvisorPractice" WHERE "fileId" IS NOT NULL;

ALTER TABLE "NiceJobsAdvisorPractice"
  DROP CONSTRAINT "NiceJobsAdvisorPractice_response_format",
  DROP CONSTRAINT "NiceJobsAdvisorPractice_allowed_formats",
  DROP COLUMN "submissionType", DROP COLUMN "fileId", DROP COLUMN "filename",
  DROP COLUMN "mime", DROP COLUMN "bytes", DROP COLUMN "digest",
  ALTER COLUMN "submittedTypes" SET NOT NULL,
  ADD CONSTRAINT "NiceJobsAdvisorPractice_allowed_formats" CHECK (
    cardinality("allowedTypesSnapshot") BETWEEN 1 AND 5
    AND "allowedTypesSnapshot" <@ ARRAY['text', 'image', 'audio', 'video', 'document']::TEXT[]
    AND cardinality("submittedTypes") BETWEEN 1 AND 5
    AND "submittedTypes" <@ "allowedTypesSnapshot"
    AND ('text' = ANY ("submittedTypes")) = ("response" <> '')
    AND ("uploadKey" IS NOT NULL) = ("submittedTypes" && ARRAY['image','audio','video','document']::TEXT[])
  );

COMMIT;
