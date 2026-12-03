import type { Prisma } from "@prisma/client";
import { activeMembershipWhere } from "@server/services/authorization/business-scope";
import { operationalEvent } from "@server/services/domain/operational-events";
import { applicantRoleKey } from "./applicant-access";
import { NiceJobsError } from "./input";

const roleKey = "nicejobs-activated-participant";
const permissionKey = "nicejobs.workspace.self";

// The caller verifies the offer, readiness decision and active assignment in this transaction.
export async function enableActivatedApplicantWorkspace(db: Prisma.TransactionClient, actor: { userId: string; personId: string },
  assignment: { id: string; divisionId: string; profile: { personId: string } }, now: Date) {
  const organizationId = assignment.divisionId;
  // Concurrent activations of this person share one membership and one durable grant decision.
  await db.$queryRaw`SELECT id FROM "Membership" WHERE "personId" = ${assignment.profile.personId}
    AND "organizationId" = ${organizationId} AND "scopeKey" = 'organization' FOR UPDATE`;
  const membership = await db.membership.findFirst({
    where: {
      ...activeMembershipWhere(now), personId: assignment.profile.personId, organizationId,
      projectId: null, scope: "ORGANIZATION", scopeKey: "organization",
      roles: { some: { role: { key: applicantRoleKey, organizationId, status: "ACTIVE", principalType: "HUMAN" } } },
    },
    select: { id: true },
  });
  if (!membership) return;
  const reference = `nicejobs.participant.workspace:${membership.id}`;
  // A replay can repair a pre-existing activation, but must respect a subsequent role revocation.
  if (await db.operationalEvent.findUnique({ where: { reference }, select: { id: true } })) return;

  const permission = await db.permission.findUnique({ where: { key: permissionKey }, select: { id: true, scope: true } });
  if (permission?.scope !== "GROUP") throw new NiceJobsError("Participant workspace access needs a division-scoped permission");
  const created = await db.role.createMany({
    data: { key: roleKey, organizationId, name: "Activated Nice Jobs participant", category: "PARTICIPANT", system: true,
      description: "Access to the participant’s own active Nice Jobs workspace." },
    skipDuplicates: true,
  });
  const role = await db.role.findUniqueOrThrow({
    where: { organizationId_key: { organizationId, key: roleKey } },
    select: { id: true, status: true, principalType: true, canonical: true, system: true,
      permissions: { select: { permissionId: true }, take: 2 } },
  });
  if (created.count) {
    await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  } else if (!role.system || role.canonical || role.principalType !== "HUMAN" || role.status !== "ACTIVE" ||
      role.permissions.length !== 1 || role.permissions[0].permissionId !== permission.id) {
    throw new NiceJobsError("Participant workspace role configuration mismatch");
  }
  const assigned = await db.membershipRole.createMany({ data: { membershipId: membership.id, roleId: role.id }, skipDuplicates: true });
  await operationalEvent(db, { actorUserId: actor.userId, actorPersonId: actor.personId, organizationId,
    action: "nicejobs.participant.workspace_access", entityType: "Membership", entityId: membership.id, result: "SUCCESS", reference,
    metadata: { assignmentId: assignment.id, roleId: role.id, permission: permissionKey, newlyAssigned: assigned.count === 1 } });
}
