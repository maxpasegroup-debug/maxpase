CREATE TABLE "NiceJobsPracticeUpload" (
  "fileId" TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "advisorId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "attempt" INTEGER NOT NULL CHECK ("attempt" > 0),
  "practiceRevision" TEXT NOT NULL,
  "uploadKey" TEXT NOT NULL,
  "submissionType" TEXT NOT NULL CHECK ("submissionType" IN ('image', 'audio', 'video', 'document')),
  "filename" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL CHECK ("bytes" BETWEEN 1 AND 262144000),
  "digest" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "NiceJobsPracticeUpload_advisorId_uploadKey_key" ON "NiceJobsPracticeUpload" ("advisorId", "uploadKey");
CREATE INDEX "NiceJobsPracticeUpload_companyId_idx" ON "NiceJobsPracticeUpload" ("companyId");
CREATE INDEX "NiceJobsPracticeUpload_expiresAt_idx" ON "NiceJobsPracticeUpload" ("expiresAt");
