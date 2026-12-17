import type { Prisma } from "@prisma/client";
import { operationalEvent } from "@server/services/domain/operational-events";
import { NiceJobsError } from "./input";

const roleKey = "nicejobs-direct-worker";
const permissionKeys = ["nicejobs.work.read", "nicejobs.work.perform", "nicejobs.report.self", "nicejobs.blocker.self", "nicejobs.finance.self.read"] as const;

type Assignment = { id: string; divisionId: string; membershipId: string };

// Gives an accepted participant the narrow self-service permissions needed to read and
// complete their own assigned small jobs. Management and other workers stay out of scope.
export async function enableParticipantWorkAccess(db: Prisma.TransactionClient,
  actor: { userId: string; personId: string }, assignment: Assignment) {
  const organizationId = assignment.divisionId;
  const permissions = await db.permission.findMany({
    where: { key: { in: [...permissionKeys] } },
    select: { id: true, key: true, scope: true },
    take: permissionKeys.length + 1,
  });
  if (permissions.length !== permissionKeys.length || permissions.some(permission => permission.scope !== "GROUP")) {
    throw new NiceJobsError("Participant work permissions are not configured");
  }
  const reference = `nicejobs.participant.work:${assignment.membershipId}`;
  if (await db.operationalEvent.findUnique({ where: { reference }, select: { id: true } })) return;

  const created = await db.role.createMany({
    data: {
      key: roleKey, organizationId, name: "Nice Jobs participant work", category: "PARTICIPANT", system: true,
      description: "Complete assigned small jobs and view the participant’s own earnings.",
    },
    skipDuplicates: true,
  });
  const role = await db.role.findUniqueOrThrow({
    where: { organizationId_key: { organizationId, key: roleKey } },
    select: { id: true, status: true, principalType: true, canonical: true, system: true,
      permissions: { select: { permissionId: true }, take: permissionKeys.length + 1 } },
  });
  const expected = new Set(permissions.map(permission => permission.id));
  if (created.count) {
    await db.rolePermission.createMany({
      data: permissions.map(permission => ({ roleId: role.id, permissionId: permission.id })),
      skipDuplicates: true,
    });
  } else if (!role.system || role.canonical || role.principalType !== "HUMAN" || role.status !== "ACTIVE" ||
      role.permissions.length !== permissionKeys.length || role.permissions.some(grant => !expected.has(grant.permissionId))) {
    throw new NiceJobsError("Participant work role configuration mismatch");
  }
  const assigned = await db.membershipRole.createMany({
    data: { membershipId: assignment.membershipId, roleId: role.id },
    skipDuplicates: true,
  });
  await operationalEvent(db, {
    actorUserId: actor.userId, actorPersonId: actor.personId, organizationId,
    action: "nicejobs.participant.work_access", entityType: "Membership", entityId: assignment.membershipId,
    result: "SUCCESS", reference,
    metadata: { assignmentId: assignment.id, roleId: role.id, permissions: [...permissionKeys], newlyAssigned: assigned.count === 1 },
  });
}
