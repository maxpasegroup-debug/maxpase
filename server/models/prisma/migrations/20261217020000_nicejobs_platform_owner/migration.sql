CREATE TABLE "NiceJobsPlatformOwner" (
  "productId" TEXT PRIMARY KEY REFERENCES "Product"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "userId" TEXT NOT NULL UNIQUE REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "membershipId" TEXT NOT NULL UNIQUE REFERENCES "Membership"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Bind the existing portal administrator once. Ambiguous installations fail the unique constraint.
INSERT INTO "NiceJobsPlatformOwner" ("productId", "userId", "membershipId")
SELECT p.id, u.id, m.id
FROM "Product" p
JOIN "Organization" c ON c.id = p."organizationId" AND c.slug = 'aira-skill-city'
JOIN "Organization" d ON d.id = p."divisionId" AND d."parentId" = c.id AND d.slug = 'aira-career-hub'
JOIN "Membership" m ON m."organizationId" = d.id AND m."scopeKey" = 'hr-nicejobs-director'
JOIN "MembershipRole" mr ON mr."membershipId" = m.id
JOIN "Role" r ON r.id = mr."roleId" AND r."organizationId" = d.id AND r.key = 'nicejobs-portal-admin'
JOIN "User" u ON u."personId" = m."personId"
WHERE p.slug = 'nice-jobs' AND m."projectId" IS NULL AND m.status IN ('ACTIVE', 'INVITED', 'SUSPENDED')
  AND r."principalType" = 'HUMAN' AND r.status = 'ACTIVE';
