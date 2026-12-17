CREATE TABLE "NiceJobsJobJourneyLevel" (
    "divisionId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    "jobKey" TEXT NOT NULL,
    "position" INTEGER NOT NULL CHECK ("position" > 0),
    "title" TEXT NOT NULL,
    PRIMARY KEY ("divisionId", "jobKey", "position")
);

ALTER TABLE "NiceJobsAdvisorLesson"
    ADD COLUMN "journeyLevel" INTEGER,
    ADD CONSTRAINT "NiceJobsAdvisorLesson_level_requires_job" CHECK ("journeyLevel" IS NULL OR "jobKey" IS NOT NULL),
    ADD CONSTRAINT "NiceJobsAdvisorLesson_divisionId_jobKey_journeyLevel_fkey"
        FOREIGN KEY ("divisionId", "jobKey", "journeyLevel") REFERENCES "NiceJobsJobJourneyLevel"("divisionId", "jobKey", "position")
        ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE INDEX "NiceJobsAdvisorLesson_divisionId_jobKey_journeyLevel_created_idx"
    ON "NiceJobsAdvisorLesson"("divisionId", "jobKey", "journeyLevel", "createdAt", "id");
