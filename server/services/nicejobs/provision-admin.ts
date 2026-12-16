import type { Prisma, PrismaClient } from "@prisma/client";
import { isValidPhoneNumber } from "libphonenumber-js";
import { z } from "zod";
import { niceJobsPortalAdminRole } from "@server/services/authorization/nicejobs-staff";
import { workforcePermissions } from "@server/services/authorization/registry";
import { operationalEvent } from "@server/services/domain/operational-events";
import { BOSS_EMAIL } from "@server/services/group/identity";
import { activeDirectorMembership } from "@server/services/portals/nicejobs-director-access";
import { plainText } from "@server/services/security/plain-text";

const contact = z.object({
  name: plainText(160, 1),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).refine(value => value !== BOSS_EMAIL && value !== "boss@nicejobs.online"),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).refine(value => isValidPhoneNumber(value)),
}).strict();

// These shared capabilities back the operations reachable from the Nice Jobs workspace.
const sharedCapabilities = new Set([
  "organization.read", "audit.read", "brand.read", "brand.manage", "company.read", "company.manage",
  "product.read", "program.read", "project.read", "goal.read", "executive.read", "person.read",
  "role.read", "membership.read", "membership.manage", "membership.assign_role", "user.read", "user.update",
  "approval.read", "approval.decide", "attention.manage", "control.read", "event.read", "operations.process",
  "automation.read", "automation.manage", "automation.process", "integration.manage", "notification.read",
  "notification.generate", "reminder.read", "reminder.manage", "request.manage", "task.read", "task.manage",
  "workflow.read", "workflow.transition", "sia.access.read", "sia.access.manage", "sia.propose",
]);
const rolePermissions = workforcePermissions.filter(p => p.scope !== "GLOBAL" && (p.key.startsWith("nicejobs.") || sharedCapabilities.has(p.key)));

export class AdminProvisionError extends Error {}

async function adminRole(db: Prisma.TransactionClient, organizationId: string) {
  const keys = rolePermissions.map(p => p.key);
  const permissions = await db.permission.findMany({ where: { key: { in: keys } }, select: { id: true, key: true, scope: true } });
  const byKey = new Map(permissions.map(p => [p.key, p.scope]));
  if (rolePermissions.some(p => byKey.get(p.key) !== p.scope)) throw new AdminProvisionError("Migrate and seed the Nice Jobs permissions before inviting an admin.");
  const role = await db.role.upsert({
    where: { organizationId_key: { organizationId, key: niceJobsPortalAdminRole } }, update: {},
    create: { organizationId, key: niceJobsPortalAdminRole, name: "Nice Jobs administrator", principalType: "HUMAN",
      permissions: { createMany: { data: permissions.map(p => ({ permissionId: p.id })) } } },
    include: { permissions: { select: { permissionId: true } } },
  });
  const assigned = new Set(role.permissions.map(p => p.permissionId));
  if (role.status !== "ACTIVE" || role.principalType !== "HUMAN" || assigned.size !== permissions.length || permissions.some(p => !assigned.has(p.id))) {
    throw new AdminProvisionError("The existing Nice Jobs administrator role requires review.");
  }
  return role;
}

export async function prepareNiceJobsAdmin(client: PrismaClient, raw: unknown) {
  const { name, email, phone } = contact.parse(raw);
  return client.$transaction(async db => {
    const division = await db.organization.findFirstOrThrow({ where: { slug: "aira-career-hub", type: "DIVISION", status: "ACTIVE",
      parent: { slug: "aira-skill-city", type: "COMPANY", status: "ACTIVE", company: { status: "ACTIVE" } } }, select: { id: true, parentId: true } });
    // Serialize operator runs, including the first creation of the shared administrator role.
    await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${division.id} FOR UPDATE`;
    const companyId = division.parentId!;
    const brand = await db.brand.findFirstOrThrow({ where: { organizationId: companyId, slug: "nice-jobs", parentBrandId: null, status: "ACTIVE" }, select: { id: true } });
    const role = await adminRole(db, division.id);
    const users = await db.user.findMany({ where: { OR: [{ email: { equals: email, mode: "insensitive" } }, { jobsPhone: phone }] }, include: { person: true }, take: 2 });
    const existing = users[0];
    if (existing) {
      const person = existing.person;
      const metadata = JSON.parse(person?.metadata ?? "{}");
      if (users.length !== 1 || existing.email !== email || existing.jobsPhone !== phone || person?.email !== email || person.phone !== phone || person.displayName !== name ||
          person.status !== "ACTIVE" || metadata.authenticationRealm !== "jobs" || metadata.identitySource !== "HR_APPOINTMENT" || metadata.staffVerificationMethod !== "EMAIL") {
        throw new AdminProvisionError("Email or mobile belongs to a different identity. Existing access was preserved.");
      }
      const member = await db.membership.findUnique({ where: { personId_organizationId_scopeKey: { personId: person.id, organizationId: division.id, scopeKey: "hr-nicejobs-director" } },
        include: { roles: { select: { roleId: true } } } });
      if (!member || member.roles.length !== 1 || member.roles[0].roleId !== role.id) throw new AdminProvisionError("The existing appointment has a different role.");
      if (existing.status === "ACTIVE" && await activeDirectorMembership(db, existing.id, division.id) === member.id)
        return { userId: existing.id, active: true };
      if (existing.status !== "INACTIVE" || member.status !== "INVITED" || !["PENDING", "INVITED"].includes(metadata.staffOnboarding))
        throw new AdminProvisionError("The existing appointment is unavailable for activation.");
      return { userId: existing.id, active: false };
    }
    const administrator = await db.membership.findFirst({
      where: { organizationId: division.id, scopeKey: "hr-nicejobs-director", roles: { some: { roleId: role.id } } },
      select: { id: true },
    });
    if (administrator) throw new AdminProvisionError("A Nice Jobs administrator already exists. Use the existing administrator account.");
    if (await db.person.findFirst({ where: { OR: [{ email: { equals: email, mode: "insensitive" } }, { phone }] }, select: { id: true } }))
      throw new AdminProvisionError("Email or mobile already belongs to another person.");
    const person = await db.person.create({ data: { displayName: name, email, phone,
      metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffVerificationMethod: "EMAIL", staffOnboarding: "PENDING" }) } });
    const user = await db.user.create({ data: { personId: person.id, email, jobsPhone: phone, status: "INACTIVE" } });
    await db.employment.create({ data: { personId: person.id, companyId, status: "ACTIVE", designation: "Nice Jobs administrator",
      assignments: { create: { brandId: brand.id, designation: "Nice Jobs administrator", status: "ACTIVE", startDate: new Date() } } } });
    const membership = await db.membership.create({ data: { organizationId: division.id, personId: person.id, scopeKey: "hr-nicejobs-director", status: "INVITED",
      roles: { create: { roleId: role.id } } } });
    const product = await db.product.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: companyId, slug: "nice-jobs" } }, select: { id: true } });
    await db.niceJobsPlatformOwner.create({ data: { productId: product.id, membershipId: membership.id, userId: user.id } });
    await operationalEvent(db, { organizationId: division.id, entityType: "User", entityId: user.id, action: "nicejobs.admin_appointment_created",
      result: "SUCCESS", metadata: { source: "OPERATOR_CLI", roleId: role.id } });
    return { userId: user.id, active: false };
  });
}
