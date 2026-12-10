import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { enableParticipantWorkAccess } from "@server/services/nicejobs/participant-work-access";
import { readParticipantAssignments } from "@server/services/nicejobs/participant-assignments";
import type { PrismaClient } from "@prisma/client";
import { createAccessContext } from "@server/services/authorization/engine";
import { enableActivatedApplicantWorkspace } from "@server/services/nicejobs/applicant-workspace-access";
import { createEmployeeService } from "@server/services/nicejobs/employee";

export async function checkActivatedWorkspaceAccess(db: PrismaClient, userId: string, actor: { userId: string; personId: string }, assignmentId: string) {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || !/^\/nicejobs_test_[0-9a-f]{32}$/.test(url.pathname)) {
    throw new Error("The workspace access fixture requires the disposable PostgreSQL test database.");
  }
  const assignment = await db.niceJobsAssignment.findUniqueOrThrow({ where: { id: assignmentId }, include: { profile: true } });
  const organizationId = assignment.divisionId;
  const membership = await db.membership.findUniqueOrThrow({
    where: { personId_organizationId_scopeKey: { personId: assignment.profile.personId, organizationId, scopeKey: "organization" } },
  });
  const reference = `nicejobs.participant.workspace:${membership.id}`;
  const grant = () => db.$transaction(tx => enableActivatedApplicantWorkspace(tx, actor, assignment, new Date()));
  const permissions = async () => (await createAccessContext(userId, db)).grants.map(g => [g.key, g.organizationId, g.includeDescendants]).sort();
  const initial = await permissions();
  assert.ok(initial.every(([key]) => key !== "nicejobs.workspace.self"));
  const employee = createEmployeeService(db).internal;
  const own = (id: string) => db.$transaction(async tx => employee.own(tx, await employee.boundary(tx, userId), id));
  await assert.rejects(own(assignmentId), /Access denied/);

  await Promise.all([grant(), grant()]);
  assert.deepEqual(await permissions(), [...initial, ["nicejobs.workspace.self", organizationId, false]].sort());
  assert.equal((await own(assignmentId)).id, assignmentId);
  const foreign = await db.niceJobsAssignment.findFirstOrThrow({ where: { divisionId: organizationId, profileId: { not: assignment.profileId } } });
  await assert.rejects(own(foreign.id), /No unique active assignment/);
  const grantEvent = await db.operationalEvent.findUniqueOrThrow({ where: { reference } });
  const evidence = JSON.parse(grantEvent.metadata!);
  assert.equal(evidence.newlyAssigned, true);
  assert.equal(grantEvent.actorUserId, actor.userId);
  const roleAssignment = { membershipId: membership.id, roleId: evidence.roleId as string };
  assert.equal(await db.membershipRole.count({ where: roleAssignment }), 1);

  // Simulate an older, manually assigned role with no receipt, keeping the fixture changes inside a rolled-back transaction.
  const rollback = new Error("end workspace access fixture");
  await assert.rejects(db.$transaction(async tx => {
    await tx.operationalEvent.delete({ where: { reference } });
    const finance = await tx.permission.findUniqueOrThrow({ where: { key: "nicejobs.finance.reconcile" } });
    const extraPermission = await tx.rolePermission.create({ data: { roleId: roleAssignment.roleId, permissionId: finance.id } });
    await assert.rejects(enableActivatedApplicantWorkspace(tx, actor, assignment, new Date()), /role configuration mismatch/);
    await tx.rolePermission.delete({ where: { id: extraPermission.id } });
    await tx.membership.update({ where: { id: membership.id }, data: { endDate: new Date(0) } });
    await enableActivatedApplicantWorkspace(tx, actor, assignment, new Date());
    assert.equal(await tx.operationalEvent.count({ where: { reference } }), 0);
    await tx.membership.update({ where: { id: membership.id }, data: { endDate: null } });
    await enableActivatedApplicantWorkspace(tx, actor, assignment, new Date());
    const existing = await tx.operationalEvent.findUniqueOrThrow({ where: { reference } });
    assert.equal(JSON.parse(existing.metadata!).newlyAssigned, false);
    await tx.membershipRole.delete({ where: { membershipId_roleId: roleAssignment } });
    await enableActivatedApplicantWorkspace(tx, actor, assignment, new Date());
    assert.equal(await tx.membershipRole.count({ where: roleAssignment }), 0);
    throw rollback;
  }), error => error === rollback);

  await db.$transaction(tx => enableParticipantWorkAccess(tx, actor, { id: assignmentId, divisionId: organizationId, membershipId: membership.id }));
  const service = createEmployeeService(db);
  const assign = (title: string, practical: boolean) => service.mutate(actor.userId, {
    operation: "ASSIGN_TASK", assignmentId, title, description: "Record the agreed next step.",
    isLevelTraining: practical, evidenceRequired: practical, reason: "Participant practice", confirmed: true, idempotencyKey: randomUUID(),
  });
  const progress = async () => (await readParticipantAssignments(userId)).find(row => row.id === assignmentId)!;
  const before = await progress();
  const ordinary = await assign("Monthly follow-up", false);
  const job = await assign("Document one assigned learner enquiry", true);
  const jobs = await service.work(userId, { workspaceId: assignmentId, view: "level" });
  assert.ok(jobs.records.some(task => task.id === job.id && task.evidenceRequired));
  assert.ok(!jobs.records.some(task => task.id === ordinary.id));
  assert.equal((await progress()).total, before.total + 1);
  const change = async (to: "IN_PROGRESS" | "COMPLETED", evidence?: { text: string }) => {
    const { task } = await service.ownTask(userId, job.id);
    return service.mutate(userId, { operation: "TASK_STATE", taskId: job.id, revision: task.revision,
      to, evidence, confirmed: true, idempotencyKey: randomUUID() });
  };
  await change("IN_PROGRESS");
  await assert.rejects(change("COMPLETED"), /evidence is required/);
  await change("COMPLETED", { text: "Recorded the learner’s agreed next contact date." });
  assert.equal((await progress()).completed, before.completed + 1);
  assert.equal((await service.ownTask(userId, job.id)).evidence.length, 1);
  const workRole = await db.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId, key: "nicejobs-direct-worker" } } });
  await db.membershipRole.delete({ where: { membershipId_roleId: { membershipId: membership.id, roleId: workRole.id } } });
  console.log("Verified practical-job assignment, ordinary work exclusion, required evidence and participant level progress.");

  await db.membershipRole.delete({ where: { membershipId_roleId: roleAssignment } });
  await grant();
  assert.deepEqual(await permissions(), initial);
  await assert.rejects(own(assignmentId), /Access denied/);
  console.log("Verified activated participant workspace ownership, exact division grant, concurrent retries, existing roles and revocation.");
}
