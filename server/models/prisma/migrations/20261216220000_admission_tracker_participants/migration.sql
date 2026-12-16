CREATE TABLE "NiceJobsTrackerParticipant" (
  "id" TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  "programmeId" TEXT NOT NULL REFERENCES "Program"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  "requestId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT,
  "email" TEXT,
  "notes" TEXT,
  "status" TEXT NOT NULL CHECK ("status" IN ('ENQUIRY', 'CONTACTED', 'INTERESTED', 'APPLIED', 'ENROLLED', 'NOT_PROCEEDING')),
  "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "NiceJobsTrackerParticipant_ownerId_requestId_key" ON "NiceJobsTrackerParticipant" ("ownerId", "requestId");
CREATE INDEX "NiceJobsTrackerParticipant_ownerId_id_idx" ON "NiceJobsTrackerParticipant" ("ownerId", "id");
CREATE INDEX "NiceJobsTrackerParticipant_ownerId_programmeId_id_idx" ON "NiceJobsTrackerParticipant" ("ownerId", "programmeId", "id");
