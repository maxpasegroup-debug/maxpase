CREATE TABLE "NiceJobsRecipientGroup" (
  "id" TEXT PRIMARY KEY,
  "companyId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('COMPANY', 'DIVISION')),
  "name" TEXT NOT NULL,
  "divisionIds" TEXT[] NOT NULL CHECK (cardinality("divisionIds") > 0),
  "archivedAt" TIMESTAMPTZ(3)
);
CREATE UNIQUE INDEX "NiceJobsRecipientGroup_active_name" ON "NiceJobsRecipientGroup" ("companyId", "kind", lower("name")) WHERE "archivedAt" IS NULL;
CREATE INDEX "NiceJobsRecipientGroup_companyId_archivedAt_idx" ON "NiceJobsRecipientGroup" ("companyId", "archivedAt");
ALTER TABLE "NiceJobsKnowledgeVersion" ADD COLUMN "recipientGroupId" TEXT REFERENCES "NiceJobsRecipientGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "NiceJobsKnowledgeVersion_recipientGroupId_idx" ON "NiceJobsKnowledgeVersion" ("recipientGroupId");
