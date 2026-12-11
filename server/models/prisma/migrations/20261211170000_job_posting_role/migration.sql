ALTER TABLE "NiceJobsApplication" ADD COLUMN "postingRoleId" TEXT;
CREATE INDEX "NiceJobsApplication_postingRoleId_status_idx" ON "NiceJobsApplication" ("postingRoleId", "status");
