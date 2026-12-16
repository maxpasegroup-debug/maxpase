CREATE TABLE "NiceJobsRailwayApproval" (
  "companyId" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL UNIQUE,
  "membershipId" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "sessionId" TEXT,
  "stateHash" TEXT,
  "revision" TEXT,
  "permissionDigest" TEXT,
  "expiresAt" TIMESTAMPTZ(3),
  "railwayUserId" TEXT,
  "workspaceId" TEXT,
  "closedAt" TIMESTAMPTZ(3)
);

-- Capture the existing recipient once. Future appointments never inherit this approval.
WITH candidates AS (
  SELECT c.id AS company, u.id AS account, m.id AS membership, r.id AS role,
         count(*) OVER (PARTITION BY c.id) AS candidates
  FROM "Organization" c
  JOIN "Organization" d ON d."parentId" = c.id AND d.slug = 'aira-career-hub'
  JOIN "Membership" m ON m."organizationId" = d.id AND m."scopeKey" = 'hr-nicejobs-director'
  JOIN "MembershipRole" mr ON mr."membershipId" = m.id
  JOIN "Role" r ON mr."roleId" = r.id AND r."organizationId" = d.id AND r.key = 'nicejobs-portal-admin'
  JOIN "User" u ON u."personId" = m."personId"
  WHERE c.slug = 'aira-skill-city' AND m.status = 'ACTIVE' AND u.status = 'ACTIVE'
    AND r.status = 'ACTIVE' AND m."projectId" IS NULL AND u."emailVerifiedAt" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "NiceJobsAdminAccess" a WHERE a."companyId" = c.id)
    AND NOT EXISTS (SELECT 1 FROM "AuditEvent" a WHERE a."organizationId" = c.id
                    AND a.action = 'nicejobs.admin.company_access_granted' AND a.result = 'SUCCESS')
)
INSERT INTO "NiceJobsRailwayApproval" ("companyId", "userId", "membershipId", "roleId")
SELECT company, account, membership, role FROM candidates WHERE candidates = 1;
