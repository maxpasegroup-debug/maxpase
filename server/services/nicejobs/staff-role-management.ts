import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "@server/services/portals/policy";
import { hasActiveNiceJobsDirectorRole, isVerifiedNiceJobsDirectorIdentity } from "@server/services/portals/nicejobs-director-access";
import { createBossService } from "@server/services/group/boss-service";
import { setHumanMembershipRole } from "@server/services/authorization/assignments";
import { operationalStaffRole, protectedStaffPermission, staffAccessPermission, staffRoleMembership } from "@server/services/authorization/nicejobs-staff";
import { AccessError } from "@server/services/authorization/engine";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { NiceJobsError } from "./input";
import { accountChange, accountHistory, applyAccountChange } from "./account-lifecycle";

const id = z.string().trim().min(1).max(200);
const command = z.object({
  appointmentId: id, expected: z.iso.datetime(), operation: z.enum(["GRANT", "REMOVE", "SUSPEND", "REACTIVATE", "REVOKE"]),
  roleId: id.optional(), reason: z.string().trim().min(5).max(400), confirmed: z.literal(true),
}).strict();
const permissions = { select: { permission: { select: { key: true, scope: true } } } } as const;
const roleFields = { id: true, name: true, key: true, organizationId: true, status: true, principalType: true, permissions } as const;
type Role = Prisma.RoleGetPayload<{ select: typeof roleFields }>;
type Actor = Awaited<ReturnType<typeof requirePortalAccess>>;
type TargetScope = { organizationId: string; projectId?: string | null; scope: string };
const required = ["nicejobs.command.read", "membership.read", "person.read", "role.read", "membership.manage", "membership.assign_role", "user.read", "user.update"];

async function mayDelegate(actor: Actor, role: Role, membership: TargetScope) {
  if (role.principalType !== "HUMAN" || role.organizationId !== membership.organizationId) return false;
  for (const { permission } of role.permissions) {
    if (protectedStaffPermission(permission)) return false;
    try { await actor.ctx.requireDelegation(permission, membership, membership.scope === "DESCENDANTS"); }
    catch (error) { if (error instanceof AccessError) return false; throw error; }
  }
  return true;
}

export function createStaffRoleManagement(client: PrismaClient = prisma) {
  async function authority(db: Prisma.TransactionClient, userId: string) {
    const actor = await requirePortalAccess(db, userId, "jobs");
    const org = { organizationId: actor.divisionId };
    if (actor.directorAppointment) {
      await actor.ctx.requireAccess(staffAccessPermission, org);
    } else {
      await createBossService(client).authority(userId, db);
    }
    for (const key of required) await actor.ctx.requireAccess(key, org);
    return actor;
  }

  async function targets(db: Prisma.TransactionClient, actor: Actor, ids: string[]) {
    const now = new Date(), validDates = [{ OR: [{ startDate: null }, { startDate: { lte: now } }] }, { OR: [{ endDate: null }, { endDate: { gt: now } }] }];
    const appointments = await db.hrAssignment.findMany({
      where: { id: { in: ids }, status: "ACTIVE", startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gt: now } }],
        brand: { organizationId: actor.companyId, slug: "nice-jobs", status: "ACTIVE", parentBrandId: null },
        employment: { companyId: actor.companyId, status: "ACTIVE", person: { status: "ACTIVE", id: { not: actor.ctx.user!.personId! } } } },
      select: { id: true, employment: { select: { person: { select: { id: true, displayName: true, status: true, metadata: true,
        users: { where: { status: { in: ["ACTIVE", "SUSPENDED", "ARCHIVED"] } }, select: { id: true, status: true, updatedAt: true, emailVerifiedAt: true, jobsPhoneVerifiedAt: true }, take: 2 },
        memberships: { where: { AND: validDates, OR: [{ status: "ACTIVE" }, { status: "SUSPENDED", organizationId: actor.divisionId, scopeKey: "hr-nicejobs-director" }] },
          select: { id: true, status: true, scope: true, scopeKey: true, organizationId: true, projectId: true, updatedAt: true, roles: { select: { role: { select: roleFields } } } } },
      } } } } },
    });
    const result = [];
    for (const appointment of appointments) {
      const person = appointment.employment.person, account = person.users[0];
      if (person.users.length !== 1 || !isVerifiedNiceJobsDirectorIdentity({ userId: account.id, personMetadata: person.metadata,
        emailVerifiedAt: account.emailVerifiedAt, phoneVerifiedAt: account.jobsPhoneVerifiedAt })) continue;
      const membership = person.memberships.find(m => m.scopeKey === "hr-nicejobs-director" && m.organizationId === actor.divisionId && !m.projectId);
      if (!membership || membership.roles.length !== 1) continue;
      const base = membership.roles[0].role;
      const adminAppointment = ["EMAIL", "LOCAL_PIN"].includes(JSON.parse(person.metadata!).staffVerificationMethod);
      if (!hasActiveNiceJobsDirectorRole({ ...base, organizationId: base.organizationId ?? "", permissions: base.permissions.map(p => p.permission.key) }, actor.divisionId, adminAppointment)) continue;
      const supplement = person.memberships.find(m => m.scopeKey === staffRoleMembership && m.organizationId === actor.divisionId);
      if (supplement && (supplement.projectId || supplement.scope !== "ORGANIZATION")) continue;
      const roleChecks = person.memberships.flatMap(m => m.roles.map(r => mayDelegate(actor, r.role, m)));
      if ((await Promise.all(roleChecks)).some(allowed => !allowed)) continue;
      result.push({ id: appointment.id, person, membership, supplement, base, account });
    }
    return result;
  }

  async function manageable(userId: string, appointmentIds: string[]) {
    if (!appointmentIds.length) return new Set<string>();
    try {
      const actor = await authority(client, userId);
      return new Set((await targets(client, actor, appointmentIds)).map(a => a.id));
    } catch (error) { if (error instanceof AccessError) return new Set<string>(); throw error; }
  }
  async function target(db: Prisma.TransactionClient, userId: string, appointmentId: string) {
    const actor = await authority(db, userId);
    const [item] = await targets(db, actor, [id.parse(appointmentId)]);
    if (!item) throw new AccessError("This Jobs staff appointment is outside your management authority.");
    return { actor, ...item };
  }
  async function detail(userId: string, appointmentId: string, historyAfter?: string) {
    return client.$transaction(async db => {
      const t = await target(db, userId, appointmentId);
      const org = { organizationId: t.actor.divisionId };
      const [roles, sessions, history] = await Promise.all([
        db.role.findMany({ where: { ...org, principalType: "HUMAN", status: "ACTIVE", key: { startsWith: "nicejobs-" } }, select: roleFields, orderBy: { name: "asc" } }),
        db.session.findMany({ where: { userId: t.account.id, expiresAt: { gt: new Date() } }, select: { createdAt: true, expiresAt: true }, orderBy: { createdAt: "desc" }, take: 25 }),
        accountHistory(db, t.actor.divisionId, t.account.id, historyAfter),
      ]);
      const roleSummary = (role: Role) => ({ id: role.id, name: role.name, key: role.key, permissions: role.permissions.map(p => p.permission.key).sort() });
      const assigned = [t.base, ...(t.supplement?.roles.map(r => r.role) ?? [])].map(roleSummary);
      const choices = [];
      for (const role of roles) {
        if (!assigned.some(row => row.id === role.id) && operationalStaffRole(role.key, role.permissions) &&
            await mayDelegate(t.actor, role, { ...org, scope: "ORGANIZATION" })) choices.push(roleSummary(role));
      }
      return { displayName: t.person.displayName, status: t.membership.status, expected: t.membership.updatedAt.toISOString(), assigned, choices, sessions,
        account: { status: t.account.status, updatedAt: t.account.updatedAt }, history };
    });
  }

  async function changeAccount(userId: string, raw: unknown) {
    const input = accountChange.parse(raw);
    return client.$transaction(async db => {
      const t = await target(db, userId, input.targetId);
      await applyAccountChange(db, { userId, personId: t.actor.ctx.user!.personId!, divisionId: t.actor.divisionId }, t.account, input);
    });
  }

  async function change(userId: string, raw: unknown) {
    const input = command.parse(raw);
    return client.$transaction(async db => {
      const t = await target(db, userId, input.appointmentId);
      if (t.account.status !== "ACTIVE") throw new NiceJobsError("Staff access can only be edited on an active account.");
      if (t.membership.updatedAt.toISOString() !== input.expected) throw new NiceJobsError("Staff access changed. Reload before saving.");
      const org = { organizationId: t.actor.divisionId };
      let status = t.membership.status;
      if (input.operation === "GRANT" || input.operation === "REMOVE") {
        const role = input.roleId && await db.role.findFirst({ where: { id: input.roleId, ...org, principalType: "HUMAN" }, select: roleFields });
        if (!role || status !== "ACTIVE" || !operationalStaffRole(role.key, role.permissions) || !await mayDelegate(t.actor, role, { ...org, scope: "ORGANIZATION" }))
          throw new AccessError("Select a delegated operational role on an active Jobs appointment.");
        const assigned = !!t.supplement?.roles.some(row => row.role.id === role.id), granting = input.operation === "GRANT";
        if (assigned === granting) throw new NiceJobsError("The role assignment has already changed.");
        const supplement = t.supplement ?? await db.membership.create({ data: { ...org, personId: t.person.id, scopeKey: staffRoleMembership, scope: "ORGANIZATION" } });
        await setHumanMembershipRole(db, t.actor.ctx, supplement.id, role.id, granting);
      } else if (input.operation === "SUSPEND" || input.operation === "REACTIVATE") {
        const [from, to] = input.operation === "SUSPEND" ? ["ACTIVE", "SUSPENDED"] as const : ["SUSPENDED", "ACTIVE"] as const;
        if (status !== from) throw new NiceJobsError("The requested status change is unavailable.");
        status = to;
      }
      const changed = await db.membership.updateMany({ where: { id: t.membership.id, updatedAt: t.membership.updatedAt },
        data: { status, updatedAt: new Date(Math.max(Date.now(), t.membership.updatedAt.getTime() + 1)) } });
      if (!changed.count) throw new NiceJobsError("Staff access changed. Reload before saving.");
      const revoked = ["SUSPEND", "REVOKE"].includes(input.operation) ? (await db.session.deleteMany({ where: { userId: t.account.id, expiresAt: { gt: new Date() } } })).count : 0;
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: t.actor.ctx.user!.personId, organizationId: org.organizationId,
        action: "nicejobs.staff." + input.operation.toLowerCase(), entityType: "Membership", entityId: t.membership.id, result: "SUCCESS",
        metadata: { appointmentId: input.appointmentId, reason: input.reason, previousStatus: t.membership.status, status, roleId: input.roleId ?? null, sessionsRevoked: revoked } }) });
    });
  }
  return { manageable, detail, change, changeAccount };
}
export const staffRoleManagement = createStaffRoleManagement();
