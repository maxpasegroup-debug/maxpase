import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { niceJobsPortalAdminRole, staffAccessPermission } from "@server/services/authorization/nicejobs-staff";
import { niceJobsCompanyPermissions } from "@server/services/authorization/registry";
import { boundedRead } from "@server/services/domain/query-bounds";
import { activeDirectorMembership } from "@server/services/portals/nicejobs-director-access";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";

const command = z.object({
  membershipId: z.string().min(1).max(200), expected: z.iso.datetime(),
  operation: z.enum(["GRANT_COMPANY", "REVOKE_COMPANY"]), reason: z.string().trim().min(5).max(400), confirmed: z.literal(true),
}).strict();

export function createAdminPermissions(client: PrismaClient = prisma) {
  const { boundary } = createEmployeeService(client).internal;
  type Boundary = Awaited<ReturnType<typeof boundary>>;

  async function requireManager(b: Boundary) {
    const company = { organizationId: b.company.id };
    for (const key of ["membership.manage", "membership.assign_role", "membership.scope.manage", "permission.assign"]) {
      await b.ctx.requireAccess(key, company);
    }
    for (const permission of niceJobsCompanyPermissions) await b.ctx.requireDelegation(permission, company, true);
  }

  async function accounts(db: Prisma.TransactionClient, b: Boundary, where: Prisma.MembershipWhereInput) {
    const rows = await boundedRead(take => db.membership.findMany({
      where: { AND: [where, { organizationId: b.product.division!.id, scopeKey: "hr-nicejobs-director", projectId: null,
        OR: [{ roles: { some: { role: { key: niceJobsPortalAdminRole, organizationId: b.product.division!.id } } } },
          { niceJobsAdminAccess: { is: { companyId: b.company.id } } }] }] },
      select: { id: true, personId: true, updatedAt: true, niceJobsAdminAccess: true,
        roles: { select: { role: { select: { id: true, key: true, permissions: { select: { permission: { select: { key: true } } } } } } } },
        person: { select: { displayName: true, users: { select: { id: true, email: true }, take: 2 } } } },
      orderBy: { id: "asc" }, take,
    }));
    return Promise.all(rows.map(async row => {
      const user = row.person.users.length === 1 ? row.person.users[0] : null;
      const role = row.roles.length === 1 ? row.roles[0].role : null;
      const active = !!user && role?.key === niceJobsPortalAdminRole &&
        await activeDirectorMembership(db, user.id, b.product.division!.id) === row.id;
      const grant = row.niceJobsAdminAccess;
      const bound = !!grant && active && grant.companyId === b.company.id && grant.userId === user?.id && grant.roleId === role?.id;
      const approved = new Set(bound ? grant.permissionKeys : []);
      return { id: row.id, personId: row.personId, userId: user?.id, roleId: role?.id, name: row.person.displayName, email: user?.email,
        expected: row.updatedAt.toISOString(), active, hasGrant: !!grant, previousKeys: grant?.permissionKeys ?? [],
        careerKeys: active ? role!.permissions.map(p => p.permission.key) : [],
        approved: niceJobsCompanyPermissions.filter(p => approved.has(p.key)).map(p => p.key) };
    }));
  }

  async function read(userId: string) {
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      await b.ctx.requireAccess(staffAccessPermission, { organizationId: b.product.division!.id });
      let manager = true;
      try { await requireManager(b); }
      catch (error) { if (!(error instanceof AccessError)) throw error; manager = false; }
      const rows = await accounts(db, b, manager ? {} : { personId: b.personId });
      return { company: b.company.name, accounts: rows.map(row => ({ ...row, canChange: manager && row.personId !== b.personId })) };
    });
  }

  async function change(userId: string, raw: unknown) {
    const input = command.parse(raw);
    return client.$transaction(async db => {
      const b = await boundary(db, userId);
      await b.ctx.requireAccess(staffAccessPermission, { organizationId: b.product.division!.id });
      await requireManager(b);
      const [row] = await accounts(db, b, { id: input.membershipId, personId: { not: b.personId } });
      if (!row) throw new AccessError("Select another NICEJOBS administrator in this company.");
      if (input.expected !== row.expected) throw new NiceJobsError("Permissions have changed. Reload before saving.");
      const granting = input.operation === "GRANT_COMPANY";
      if (granting && (!row.active || !row.userId || !row.roleId)) throw new AccessError("An active verified NICEJOBS administrator is required.");
      if (granting ? row.approved.length === niceJobsCompanyPermissions.length : !row.hasGrant) throw new NiceJobsError("This access setting is already saved.");
      const nextRevision = new Date(Math.max(Date.now(), Date.parse(row.expected) + 1));
      const saved = await db.membership.updateMany({ where: { id: row.id, updatedAt: new Date(row.expected) }, data: { updatedAt: nextRevision } });
      if (saved.count !== 1) throw new NiceJobsError("Permissions have changed. Reload before saving.");
      const permissionKeys = niceJobsCompanyPermissions.map(p => p.key);
      if (granting) {
        const data = { companyId: b.company.id, roleId: row.roleId!, userId: row.userId!, permissionKeys };
        await db.niceJobsAdminAccess.upsert({ where: { membershipId: row.id }, create: { membershipId: row.id, ...data }, update: data });
      } else {
        await db.niceJobsAdminAccess.delete({ where: { membershipId: row.id } });
      }
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: b.personId, organizationId: b.company.id,
        action: granting ? "nicejobs.admin.company_access_granted" : "nicejobs.admin.company_access_revoked", entityType: "Membership",
        entityId: row.id, result: "SUCCESS", metadata: { reason: input.reason, targetPersonId: row.personId, before: row.previousKeys, after: granting ? permissionKeys : [] } }) });
    }, { isolationLevel: "Serializable" });
  }
  return { read, change };
}

export const adminPermissions = createAdminPermissions();
