import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { createParticipantManagement } from "../services/nicejobs/participant-management";
import { participantAccounts } from "../services/nicejobs/participant-account";

export async function checkParticipantManagement(db: PrismaClient, directorId: string, roleId: string, divisionId: string, otherDivisionId: string) {
  const service = createParticipantManagement(db), scope = { divisionId };
  const local = await db.user.findFirstOrThrow({ where: { person: { displayName: "Local applicant" } }, select: { id: true, personId: true } });
  const director = await db.user.findUniqueOrThrow({ where: { id: directorId }, select: { personId: true } });
  const registration = { action: "nicejobs.applicant.registered", entityType: "User", result: "SUCCESS" as const };
  await db.auditEvent.createMany({ data: [
    { ...registration, entityId: local.id, organizationId: divisionId },
    { ...registration, entityId: directorId, organizationId: otherDivisionId },
    { ...registration, entityId: directorId, organizationId: divisionId, result: "FAILURE" },
  ] });
  const draftPerson = await db.person.create({ data: { displayName: "Unsubmitted registration fixture",
    metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "SELF_REGISTRATION" }) } });
  const draft = await db.user.create({ data: { email: "unsubmitted@example.invalid", personId: draftPerson.id } });
  await db.auditEvent.create({ data: { ...registration, entityId: draft.id, organizationId: divisionId } });
  const records = (await service.list(directorId, scope)).records;
  assert.ok(records.length >= 2);
  assert.equal(records.filter(row => row.id === local.id).length, 1);
  assert.equal(records.some(row => row.id === directorId), false);
  assert.equal(records.some(row => row.id === "historical-signup"), false);
  const incomplete = records.filter(row => row.profileComplete === false);
  assert.ok(incomplete.length > 0);
  assert.equal(await service.incompleteProfileCount(directorId, scope), incomplete.length);
  await assert.rejects(service.incompleteProfileCount(local.id, scope), /directory unavailable/);
  await assert.rejects(service.incompleteProfileCount(directorId, { divisionId: otherDivisionId }), /directory unavailable/);
  const setupPage = await service.list(directorId, { ...scope, setup: "incomplete", limit: 1 });
  assert.deepEqual(setupPage.records, incomplete.slice(0, 1));
  assert.equal(setupPage.next, incomplete.length > 1 ? incomplete[0].id : null);
  assert.deepEqual((await service.list(directorId, { ...scope, setup: "incomplete", after: incomplete[0].id })).records, incomplete.slice(1));
  await assert.rejects(service.list(local.id, { ...scope, setup: "incomplete" }), /directory unavailable/);
  await assert.rejects(service.list(directorId, { divisionId: otherDivisionId, setup: "incomplete" }), /directory unavailable/);
  const first = await service.list(directorId, { ...scope, limit: 1 });
  const second = await service.list(directorId, { ...scope, limit: 1, after: first.next });
  assert.deepEqual([first.records[0].id, second.records[0].id], records.slice(0, 2).map(row => row.id));
  assert.deepEqual((await service.list(directorId, { ...scope, search: "LOCAL APPLICANT" })).records.map(row => row.id), [local.id]);
  assert.equal((await service.list(directorId, { ...scope, search: ".*" })).records.length, 0);
  // More than one read batch, with a duplicate registration event in the last batch.
  const extra = Array.from({ length: 104 }, (_, index) => "incomplete-fixture-" + index);
  await db.person.createMany({ data: extra.map(id => ({ id, displayName: id })) });
  await db.user.createMany({ data: extra.map(id => ({ id, personId: id, email: id + "@example.invalid" })) });
  await db.auditEvent.createMany({ data: [...extra, extra[99]].map(entityId => ({ ...registration, entityId, organizationId: divisionId })) });
  const expected = incomplete.length + extra.length;
  assert.equal(await service.incompleteProfileCount(directorId, scope), expected);
  let listed = 0, cursor: string | null = null;
  do {
    const page = await service.list(directorId, { ...scope, setup: "incomplete", after: cursor ?? undefined });
    listed += page.records.length;
    cursor = page.next;
  } while (cursor);
  assert.equal(listed, expected);
  const restricted = await service.detail(directorId, local.id, scope);
  assert.ok(restricted.participant.niceJobsId);
  assert.deepEqual((await service.list(directorId, { ...scope, search: restricted.participant.niceJobsId })).records.map(row => row.id), [local.id]);
  assert.equal(restricted.account, null);
  assert.equal(restricted.profileComplete, true);
  assert.equal(restricted.aboutYou, "STUDENT");
  assert.ok(restricted.consent.acceptance?.termsVersion);
  assert.deepEqual(restricted.enrollments, []);
  assert.deepEqual(restricted.assignments, []);
  await assert.rejects(service.detail(directorId, directorId, scope), /Registration unavailable/);
  await assert.rejects(service.detail(directorId, local.id, { divisionId: otherDivisionId }), /directory unavailable/);
  await assert.rejects(service.list(local.id, scope), /directory unavailable/);
  await assert.rejects(service.staff(directorId, scope), /directory unavailable/);

  async function grant(key: string) {
    const { id } = await db.permission.findUniqueOrThrow({ where: { key } });
    await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId, permissionId: id } },
      create: { roleId, permissionId: id }, update: {} });
  }
  await grant("user.read");
  const full = await service.detail(directorId, local.id, scope);
  assert.ok(full.account);
  assert.deepEqual(Object.keys(full.account).sort(), ["email", "emailVerifiedAt", "jobsPhone", "jobsPhoneVerifiedAt", "status", "updatedAt"]);
  assert.equal(full.account.emailVerifiedAt, null);
  const change = async (operation: string, expected: string, targetId = draft.id) => service.changeAccount(directorId,
    { targetId, expected, operation, confirmed: true, reason: "Participant account review" });
  await assert.rejects(change("DEACTIVATE", draft.updatedAt.toISOString()));
  const updatePermission = await db.permission.findUniqueOrThrow({ where: { key: "user.update" } });
  const grantRow = { roleId, permissionId: updatePermission.id };
  await db.rolePermission.create({ data: grantRow });
  await assert.rejects(change("DELETE", draft.updatedAt.toISOString(), directorId));
  await db.session.create({ data: { userId: draft.id, expiresAt: new Date(Date.now() + 3600000) } });
  const attempts = await Promise.allSettled([change("DEACTIVATE", draft.updatedAt.toISOString()), change("DEACTIVATE", draft.updatedAt.toISOString())]);
  assert.equal(attempts.filter(attempt => attempt.status === "fulfilled").length, 1);
  const readAccount = () => db.user.findUniqueOrThrow({ where: { id: draft.id } });
  const deactivated = await readAccount();
  assert.equal(deactivated.status, "SUSPENDED");
  assert.equal(await db.session.count({ where: { userId: draft.id } }), 0);
  await change("REACTIVATE", deactivated.updatedAt.toISOString());
  await change("DELETE", (await readAccount()).updatedAt.toISOString());
  const deleted = await readAccount();
  assert.equal(deleted.status, "ARCHIVED");
  await assert.rejects(change("REACTIVATE", deleted.updatedAt.toISOString()));
  const history = (await service.detail(directorId, draft.id, scope)).history;
  assert.deepEqual(history?.events.map(event => event.action), ["Deleted", "Reactivated", "Deactivated"]);
  assert.ok(history?.events.every(event => event.reason === "Participant account review" && event.actor));
  await db.rolePermission.delete({ where: { roleId_permissionId: grantRow } });
  await grant("membership.read");
  const staff = await service.staff(directorId, { ...scope, search: "Director fixture" });
  assert.equal(staff.records.length, 1);
  assert.equal(staff.records[0].name, "Director fixture");
  assert.equal(staff.records[0].memberships[0].roles, null);
  assert.equal(staff.records[0].inviteUserId, undefined);
  await assert.rejects(service.invite(directorId, directorId), /invitation unavailable/);
  assert.notEqual(director.personId, local.personId);
  await grant("role.read");
  assert.deepEqual((await service.staff(directorId, { ...scope, search: "DIRECTOR FIXTURE" })).records[0].memberships[0].roles, ["Director"]);
  await assert.rejects(service.staff(directorId, { divisionId: otherDivisionId }), /directory unavailable/);
  console.log("Verified registration directory scope, literal search, pagination, unassigned signup, consent, and account and staff-role permissions.");

  const support = participantAccounts(db);
  await grant("operations.process");
  const [request] = await support.list(directorId, true);
  assert.ok(request);
  await assert.rejects(support.history(local.id, request.id));
  await assert.rejects(support.save(request.userId, { type: "escalate", id: request.id, expectedAt: request.updatedAt.toISOString(), reason: "Participant request" }));
  const assignment = { type: "reassign", id: request.id, expectedAt: request.updatedAt.toISOString(), reason: "Review the assigned training" };
  await assert.rejects(support.save(directorId, { ...assignment, reviewerEmail: full.account.email }));
  await support.save(directorId, { ...assignment, reviewerEmail: "director@example.invalid" });
  const assigned = (await support.list(directorId, true)).find(row => row.id === request.id)!;
  assert.equal(assigned.assignedToUserId, directorId);
  await assert.rejects(support.save(directorId, { type: "escalate", id: request.id, expectedAt: "2000-01-01T00:00:00.000Z", reason: "Stale review" }));
  await support.save(directorId, { type: "escalate", id: request.id, expectedAt: assigned.updatedAt.toISOString(), reason: "Independent review required" });
  assert.ok((await support.list(directorId, true, undefined, "ESCALATED")).some(row => row.id === request.id));
  await support.save(directorId, { type: "resolve", id: request.id, response: "Reviewed the training record." });
  assert.ok((await support.list(directorId, true, undefined, "RESOLVED")).some(row => row.id === request.id));
  assert.equal((await support.list(directorId, true)).some(row => row.id === request.id), false);
  const ownHistory = await support.history(request.userId, request.id);
  assert.deepEqual(ownHistory.events.map(row => row.event).sort(), ["escalate", "reassign", "request", "resolve"]);
  assert.ok(ownHistory.events.every(row => row.reason === null));
  assert.equal((await support.history(directorId, request.id, true)).events.find(row => row.event === "escalate")?.reason,
    "Independent review required");
  console.log("Verified support case reassignment, stale edits, escalation, resolution and private staff reasons.");
}
