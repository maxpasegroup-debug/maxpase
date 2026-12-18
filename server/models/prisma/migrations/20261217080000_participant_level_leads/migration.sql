CREATE TABLE "NiceJobsLevelLead" (
    "id" TEXT PRIMARY KEY,
    "companyId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    "personId" TEXT NOT NULL REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    "jobKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'New',
    "followUp" DATE,
    "notes" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "NiceJobsLevelLead_companyId_personId_jobKey_phone_key"
    ON "NiceJobsLevelLead"("companyId", "personId", "jobKey", "phone");
CREATE INDEX "NiceJobsLevelLead_companyId_personId_jobKey_updatedAt_id_idx"
    ON "NiceJobsLevelLead"("companyId", "personId", "jobKey", "updatedAt", "id");
