CREATE TABLE "NiceJobsAdminAccess" (
  "membershipId" TEXT PRIMARY KEY REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  "userId" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "permissionKeys" TEXT[] NOT NULL
);
