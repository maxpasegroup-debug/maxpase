-- Existing lessons were assigned exclusively to Academic Advisors.
ALTER TABLE "NiceJobsAdvisorLesson"
  ADD COLUMN "jobKey" TEXT DEFAULT 'JOB-001',
  ADD COLUMN "jobTitle" TEXT DEFAULT 'Academic Advisor';
