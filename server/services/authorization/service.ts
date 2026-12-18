import { niceJobsPortalAdminRole, operationalStaffRole, staffRoleMembership } from "./nicejobs-staff";
import { niceJobsPlatformPermissions } from "./registry";
import { activeDirectorMembership } from "@server/services/portals/nicejobs-director-access";
import { prisma } from "@server/models/db";
import type { PermissionGrant } from "@server/services/authorization/permissions";
import { activeMembershipWhere, ancestry } from "./business-scope";
import type { Prisma } from "@prisma/client";
import { AuthorizationReadBudget, loadAncestry, type ScopeNode } from "./reads";
import { READ_BUDGET, QueryBudgetError } from "@server/services/domain/query-bounds";
import { isConfiguredNiceJobsPlatformOwnerEmail } from "@server/services/nicejobs/admin-account";

export async function getPermissionGrantsForUser(userId: string, db: Prisma.TransactionClient = prisma, existingNodes?: ScopeNode[], budget = new AuthorizationReadBudget(), platform?: "nicejobs" | "nicejobs-finance"): Promise<PermissionGrant[]> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, status: true, personId: true, person: { select: { status: true } } } });
  if (!user?.personId || user.status !== "ACTIVE" || user.person?.status !== "ACTIVE") return [];
  const memberships = budget.consume(await db.membership.findMany({ where: { ...activeMembershipWhere(), personId: user.personId }, select: { id: true, organizationId: true, projectId: true, scopeKey: true, scope: true,  organization: { select: { type: true, parentId: true } }, project: { select: { organizationId: true } } }, take: budget.take, orderBy: { id: "asc" } }));
  const nodes = await loadAncestry(db, memberships.map(m => m.organizationId), budget, existingNodes);
  const director = memberships.find(m => m.scopeKey === "hr-nicejobs-director" && !m.projectId);
  const directorId = director ? await activeDirectorMembership(db, userId, director.organizationId) : null;
  const ownerRecord = platform && directorId ? await db.niceJobsPlatformOwner.findUnique({
    where: { membershipId: directorId },
    select: { userId: true, product: { select: { slug: true, status: true, divisionId: true, organizationId: true } } },
  }) : null;
  const configuredAdmin = isConfiguredNiceJobsPlatformOwnerEmail(user.email);
  const ownerProduct = platform && directorId && configuredAdmin && ownerRecord?.userId !== userId
    ? await db.product.findUnique({ where: { organizationId_slug: { organizationId: director!.organization.parentId ?? "", slug: "nice-jobs" } }, select: { slug: true, status: true, divisionId: true, organizationId: true } })
    : null;
  const owner = platform && directorId && (ownerRecord?.userId === userId || ownerProduct)
    ? { userId, product: (ownerRecord?.userId === userId ? ownerRecord.product : ownerProduct)! }
    : null;
  const valid = memberships.filter(m => {
    const path = ancestry(nodes, m.organizationId);
    // Operational roles follow the verified HR appointment and are limited to its own division.
    const supplemental = m.scopeKey === staffRoleMembership && m.scope === "ORGANIZATION" && !!directorId && m.organizationId === director?.organizationId;
    return path.length > 0 && path.every(n => n.status === "ACTIVE") && (m.projectId ? !!m.project && m.project.organizationId === m.organizationId && m.scopeKey === "project:" + m.projectId : m.scopeKey === "organization" || m.id === directorId || supplemental);
  });
  const assignments = budget.consume(await db.membershipRole.findMany({ where: { membershipId: { in: valid.map(m => m.id) }, role: { status: "ACTIVE", principalType: "HUMAN" } }, select: { membershipId: true, roleId: true, role: { select: { organizationId: true, name: true, key: true } } }, take: budget.take, orderBy: { id: "asc" } }));
  const permissions = budget.consume(await db.rolePermission.findMany({ where: { roleId: { in: [...new Set(assignments.map(a => a.roleId))] } }, select: { roleId: true, permission: { select: { key: true, scope: true } } }, take: budget.take, orderBy: { id: "asc" } }));
  const byRole = new Map<string, typeof permissions>();
  for (const p of permissions) { const rows = byRole.get(p.roleId) ?? []; rows.push(p); byRole.set(p.roleId, rows); }
  const byMembership = new Map<string, typeof assignments>();
  for (const a of assignments) { const rows = byMembership.get(a.membershipId) ?? []; rows.push(a); byMembership.set(a.membershipId, rows); }
  const grants: PermissionGrant[] = [];
  for (const m of valid) for (const a of byMembership.get(m.id) ?? []) {
    if (m.scopeKey === staffRoleMembership && (a.role.organizationId !== m.organizationId || !operationalStaffRole(a.role.key, byRole.get(a.roleId) ?? []))) continue;
    if (a.role.organizationId !== null && a.role.organizationId !== m.organizationId) continue;
    if (owner?.userId === userId && m.id === directorId && a.role.key === niceJobsPortalAdminRole &&
        owner.product.slug === "nice-jobs" && owner.product.status === "ACTIVE" &&
        owner.product.divisionId === m.organizationId && owner.product.organizationId === m.organization.parentId) {
      // The hierarchy locates this platform's programmes. These grants exist only inside NICEJOBS services.
      for (const { key, scope } of niceJobsPlatformPermissions) {
        if (grants.length >= READ_BUDGET) throw new QueryBudgetError();
        grants.push({ key, scope, organizationId: owner.product.organizationId, includeDescendants: true,
          membershipId: m.id, roleId: a.roleId, roleName: "NICEJOBS Owner", niceJobsOwner: true });
      }
      // NICEJOBS jobs and Finance also read the learner, programme and business area for a record.
      const supportKeys = ["person.read", "program.read", "organization.read"];
      if (platform === "nicejobs-finance") supportKeys.push("control.read", "request.manage", "request.read", "approval.read", "approval.decide", "notification.read");
      for (const key of supportKeys) {
        if (grants.length >= READ_BUDGET) throw new QueryBudgetError();
        grants.push({ key, scope: "GROUP", organizationId: owner.product.organizationId, includeDescendants: true,
          membershipId: m.id, roleId: a.roleId, roleName: "NICEJOBS Owner", niceJobsOwner: true });
      }
    }
    for (const p of byRole.get(a.roleId) ?? []) {
      if ((m.projectId || m.id === directorId) && p.permission.scope === "GLOBAL") continue;
      if (grants.length === READ_BUDGET) throw new QueryBudgetError();
      grants.push({ key: p.permission.key, scope: p.permission.scope, organizationId: m.organizationId, organizationType: m.organization.type, includeDescendants: m.id !== directorId && !m.projectId && m.scope === "DESCENDANTS", projectId: m.projectId, membershipId: m.id, roleId: a.roleId, roleName: a.role.name });
    }
  }
  return grants;
}
