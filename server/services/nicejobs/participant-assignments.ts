import type { Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { employeeService } from "./employee";
import { workspaceAssignments } from "./participant-lead-assignments";

export async function readParticipantAssignments(userId: string) {
  return readTransaction(prisma, db => participantAssignmentsIn(db, userId));
}

export async function participantAssignmentsIn(db: Prisma.TransactionClient, userId: string) {
  const employee = employeeService.internal;
  const boundary = await employee.boundary(db, userId);
  const assignments = await workspaceAssignments(db, employee, boundary);
  const direct = assignments.filter(row => !row.onboarding);
  const events = direct.length ? await db.operationalEvent.findMany({ where: { entityId: { in: direct.map(row => row.id) },
    entityType: "NiceJobsAssignment", eventType: "nicejobs.participant.auto_assignment", status: "SUCCEEDED" },
    select: { entityId: true, reference: true } }) : [];
  const prefix = "nicejobs.participant.assignment:";
  const origins = new Map(events.filter(event => event.reference?.startsWith(prefix)).map(event => [event.entityId, event.reference.slice(prefix.length)]));
  return Promise.all(assignments.map(async assignment => {
    const where = employee.taskWhere(boundary, assignment);
    const counts = await db.task.groupBy({
      by: ["status"], where: { ...where, isLevelTraining: true, status: { not: "CANCELLED" } }, _count: { _all: true },
    });
    return {
      applicationId: assignment.onboarding?.applicationId ?? origins.get(assignment.id),
      id: assignment.id, title: assignment.version.title, versionId: assignment.versionId, templateCode: assignment.version.template.code,
      total: counts.reduce((sum, group) => sum + group._count._all, 0),
      completed: counts.find(group => group.status === "COMPLETED")?._count._all ?? 0,
    };
  }));
}

export type ParticipantAssignment = Awaited<ReturnType<typeof readParticipantAssignments>>[number];
