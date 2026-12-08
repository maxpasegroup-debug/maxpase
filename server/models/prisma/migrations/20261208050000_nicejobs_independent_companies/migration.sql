CREATE TABLE "NiceJobsIndependentCompany" (
  "id" TEXT PRIMARY KEY,
  "registryOrganizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "legalName" TEXT,
  "description" TEXT,
  "website" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "archivedAt" TIMESTAMPTZ(3)
);
CREATE INDEX "NiceJobsIndependentCompany_registryOrganizationId_archivedAt_idx"
  ON "NiceJobsIndependentCompany" ("registryOrganizationId", "archivedAt");
CREATE UNIQUE INDEX "NiceJobsIndependentCompany_active_name"
  ON "NiceJobsIndependentCompany" ("registryOrganizationId", lower("name")) WHERE "archivedAt" IS NULL;
