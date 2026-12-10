CREATE TABLE "NiceJobsTrainingSession" (
  "id" TEXT PRIMARY KEY,
  "divisionId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "versionId" TEXT REFERENCES "NiceJobsVersion"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "facilitator" TEXT,
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "endsAt" TIMESTAMPTZ(3) NOT NULL,
  "timezone" TEXT NOT NULL,
  "location" TEXT,
  "joinUrl" TEXT,
  "capacity" INTEGER CHECK ("capacity" IS NULL OR "capacity" > 0),
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK ("status" IN ('SCHEDULED','CANCELLED','COMPLETED')),
  "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("endsAt" > "startsAt")
);
CREATE INDEX "NiceJobsTrainingSession_divisionId_startsAt_id_idx" ON "NiceJobsTrainingSession" ("divisionId", "startsAt", "id");
CREATE INDEX "NiceJobsTrainingSession_status_startsAt_id_idx" ON "NiceJobsTrainingSession" ("status", "startsAt", "id");
