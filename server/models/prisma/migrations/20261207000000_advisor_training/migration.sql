CREATE TABLE "NiceJobsAdvisorLesson" (
  "id" TEXT PRIMARY KEY,
  "divisionId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "title" TEXT NOT NULL,
  "instructions" TEXT NOT NULL,
  "resources" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "NiceJobsAdvisorLesson_divisionId_createdAt_id_idx" ON "NiceJobsAdvisorLesson" ("divisionId", "createdAt", "id");

CREATE TABLE "NiceJobsAdvisorPractice" (
  "id" TEXT PRIMARY KEY,
  "lessonId" TEXT NOT NULL REFERENCES "NiceJobsAdvisorLesson"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "advisorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "attempt" INTEGER NOT NULL CHECK ("attempt" > 0),
  "response" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK ("status" IN ('SUBMITTED','REVISION','COMPLETE')),
  "feedback" TEXT,
  "reviewerId" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "reviewedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "NiceJobsAdvisorPractice_lessonId_advisorId_attempt_key" ON "NiceJobsAdvisorPractice" ("lessonId", "advisorId", "attempt");
CREATE INDEX "NiceJobsAdvisorPractice_status_createdAt_id_idx" ON "NiceJobsAdvisorPractice" ("status", "createdAt", "id");
