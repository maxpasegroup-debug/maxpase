-- Practice completion continues to come from the original, independently reviewed attempts.
CREATE TABLE "NiceJobsLessonProgress" (
    "advisorId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "lastOpenedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),
    CONSTRAINT "NiceJobsLessonProgress_pkey" PRIMARY KEY ("advisorId", "lessonId"),
    CONSTRAINT "NiceJobsLessonProgress_advisorId_fkey" FOREIGN KEY ("advisorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
    CONSTRAINT "NiceJobsLessonProgress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "NiceJobsAdvisorLesson"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);
CREATE INDEX "NiceJobsLessonProgress_lessonId_idx" ON "NiceJobsLessonProgress"("lessonId");

CREATE TABLE "NiceJobsLevelStudy" (
    "advisorId" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "deadlineAt" TIMESTAMPTZ(3),
    CONSTRAINT "NiceJobsLevelStudy_pkey" PRIMARY KEY ("advisorId", "jobKey"),
    CONSTRAINT "NiceJobsLevelStudy_advisorId_fkey" FOREIGN KEY ("advisorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);
