BEGIN;

-- Keep participant files outside the reusable lesson and marketing content library.
ALTER TABLE "NiceJobsAdvisorPractice"
  ADD COLUMN "submissionType" TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN "fileId" TEXT,
  ADD COLUMN "filename" TEXT,
  ADD COLUMN "mime" TEXT,
  ADD COLUMN "bytes" INTEGER,
  ADD COLUMN "digest" TEXT,
  ADD COLUMN "uploadKey" TEXT,
  ADD CONSTRAINT "NiceJobsAdvisorPractice_response_format" CHECK (
    ("submissionType" = 'text' AND num_nonnulls("fileId", "filename", "mime", "bytes", "digest", "uploadKey") = 0)
    OR ("submissionType" IN ('image', 'audio', 'video', 'document') AND "response" = '' AND "bytes" > 0
      AND num_nonnulls("fileId", "filename", "mime", "bytes", "digest", "uploadKey") = 6)
  );
CREATE UNIQUE INDEX "NiceJobsAdvisorPractice_fileId_key" ON "NiceJobsAdvisorPractice" ("fileId");
CREATE UNIQUE INDEX "NiceJobsAdvisorPractice_advisorId_uploadKey_key" ON "NiceJobsAdvisorPractice" ("advisorId", "uploadKey");

COMMIT;
