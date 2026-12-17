-- Upgrade the existing system work role without restoring revoked memberships.
INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT gen_random_uuid()::text, r.id, p.id
FROM "Role" r
JOIN "Organization" d ON d.id = r."organizationId" AND d.type = 'DIVISION'
JOIN "Organization" c ON c.id = d."parentId" AND c.slug = 'aira-skill-city'
JOIN "Permission" p ON p.key = 'nicejobs.finance.self.read' AND p.scope = 'GROUP'
WHERE r.key = 'nicejobs-direct-worker' AND r.system AND NOT r.canonical
  AND r.category = 'PARTICIPANT' AND r."principalType" = 'HUMAN'
  AND (SELECT array_agg(g.key::text ORDER BY g.key)
       FROM "RolePermission" rp JOIN "Permission" g ON g.id = rp."permissionId"
       WHERE rp."roleId" = r.id) = ARRAY['nicejobs.blocker.self', 'nicejobs.report.self', 'nicejobs.work.perform', 'nicejobs.work.read']
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
