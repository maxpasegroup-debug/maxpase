import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createParticipantManagement } from "../services/nicejobs/participant-management";
import { createWorkforceCommandCenter } from "../services/nicejobs/command-center";
import { participantAccounts } from "../services/nicejobs/participant-account";
import { ApplicantContactConflict, createApplicantAccess } from "../services/nicejobs/applicant-access";
import { createJobsEmailAuth } from "../services/auth/jobs-email-auth";
import { createAuthenticationService } from "../services/auth/service";
import { createJobsRegistrationPin } from "../services/auth/jobs-pin-activation";
import { approveDueRegistration, automaticApprovalStatus } from "../services/nicejobs/registration-approval";
import { createRegistrationMail } from "../services/nicejobs/registration-email";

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
  const contact = { email: "unsubmitted@example.invalid", country: "US", nationalNumber: "2025550197" };
  const phone = "+1" + contact.nationalNumber;
  const draftPerson = await db.person.create({ data: { displayName: "Unsubmitted registration fixture", email: contact.email, phone,
    metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "SELF_REGISTRATION" }) } });
  const draft = await db.user.create({ data: { email: contact.email, jobsPhone: phone, personId: draftPerson.id } });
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
  const dashboard = createWorkforceCommandCenter(db);
  const registeredTotal = async () => {
    const { registration } = (await dashboard.executiveOverview(directorId, scope)).outcomes;
    assert.ok(registration);
    return registration.total;
  };
  const totalBeforeDeletion = await registeredTotal();
  const attempts = await Promise.allSettled([change("DEACTIVATE", draft.updatedAt.toISOString()), change("DEACTIVATE", draft.updatedAt.toISOString())]);
  assert.equal(attempts.filter(attempt => attempt.status === "fulfilled").length, 1);
  const readAccount = () => db.user.findUniqueOrThrow({ where: { id: draft.id } });
  const deactivated = await readAccount();
  assert.equal(deactivated.status, "SUSPENDED");
  assert.equal(await registeredTotal(), totalBeforeDeletion);
  assert.equal(await db.session.count({ where: { userId: draft.id } }), 0);
  const applicants = createApplicantAccess(db);
  const signup = () => applicants.register({ ...contact, displayName: "Returning applicant", acknowledge: true }, false,
    { introSessionId: null, introLanguage: null, introCompletedAt: null });
  await assert.rejects(signup(), ApplicantContactConflict);
  await change("REACTIVATE", deactivated.updatedAt.toISOString());
  const applicantRole = await db.role.findFirstOrThrow({ where: { key: "nicejobs-public-applicant", organizationId: divisionId } });
  await db.membership.create({ data: { personId: draftPerson.id, organizationId: divisionId,
    roles: { create: { roleId: applicantRole.id } } } });
  const secret = randomBytes(48).toString("hex");
  let mailTime = Date.now();
  let code = "";
  const mail = createJobsEmailAuth(db, {
    env: { NICEJOBS_EMAIL_AUTH_ENABLED: "true", NICEJOBS_OTP_SECRET: secret, NICEJOBS_AUTH_FROM: "sender@example.invalid", RESEND_API_KEY: "local-test-provider" },
    now: () => new Date(mailTime),
    send: async message => { code = message.code; return "fixture-receipt"; },
  });
  const oldProof = await mail.beginRegistration(draft.id);
  const oldCode = code;
  await change("DELETE", (await readAccount()).updatedAt.toISOString());
  const deleted = await readAccount();
  assert.equal(deleted.status, "ARCHIVED");
  assert.equal(await registeredTotal(), totalBeforeDeletion - 1);
  const directory = await service.list(directorId, { ...scope, search: draftPerson.displayName });
  assert.equal(directory.records.find(row => row.id === draft.id)?.status, "ARCHIVED",
    "Deleted accounts remain visible in the participant directory");
  assert.equal(await db.user.findUnique({ where: { email: contact.email } }), null);
  assert.equal(await db.user.findUnique({ where: { jobsPhone: phone } }), null);
  assert.equal(await db.person.findUnique({ where: { email: contact.email } }), null);
  await assert.rejects(change("REACTIVATE", deleted.updatedAt.toISOString()));
  const history = (await service.detail(directorId, draft.id, scope)).history;
  assert.deepEqual(history?.events.map(event => event.action), ["Deleted", "Reactivated", "Deactivated"]);
  assert.ok(history?.events.every(event => event.reason === "Participant account review" && event.actor));
  const attemptsAfterDeletion = await Promise.allSettled([signup(), signup()]);
  const successes = attemptsAfterDeletion.filter(result => result.status === "fulfilled");
  assert.equal(successes.length, 1);
  assert.equal(await registeredTotal(), totalBeforeDeletion);
  assert.ok(attemptsAfterDeletion.some(result => result.status === "rejected" && result.reason instanceof ApplicantContactConflict));
  const replacement = await db.user.findUniqueOrThrow({ where: { id: successes[0].value.userId }, include: {
    person: { include: { memberships: { include: { roles: { include: { role: true } } } } } }, niceJobsRegistration: true } });
  assert.notEqual(replacement.id, draft.id);
  assert.notEqual(replacement.personId, draftPerson.id);
  assert.equal(replacement.email, contact.email);
  assert.equal(replacement.jobsPhone, phone);
  assert.equal(replacement.jobsPinHash, null);
  assert.equal(replacement.emailVerifiedAt, null);
  assert.equal(replacement.niceJobsRegistration?.status, "DRAFT");
  assert.deepEqual(replacement.person?.memberships.flatMap(m => m.roles.map(r => r.role.key)), ["nicejobs-public-applicant"]);
  await assert.rejects(mail.completeRegistration({ challengeId: oldProof.challengeId, code: oldCode }, secret));
  mailTime += 60_000;
  const proof = await mail.beginRegistration(replacement.id);
  const verified = await mail.completeRegistration({ challengeId: proof.challengeId, code }, secret);
  assert.equal(verified.session.userId, replacement.id);
  const pin = "830297";
  await createJobsRegistrationPin(db)(replacement.id, verified.session.id, { pin, confirmPin: pin, acceptLegal: true });
  const auth = createAuthenticationService(db);
  const login = (value = pin) => auth.loginJobsPin({ country: contact.country, nationalNumber: contact.nationalNumber, pin: value }, secret);
  const signedIn = await login();
  assert.equal(signedIn?.session.userId, replacement.id);
  const changeReplacement = async (action: string) => {
    const current = await db.user.findUniqueOrThrow({ where: { id: replacement.id } });
    return change(action, current.updatedAt.toISOString(), current.id);
  };
  await changeReplacement("DEACTIVATE");
  assert.equal(await auth.validate(signedIn!.token, secret, "jobs"), null);
  await assert.rejects(login(), /Your account is deactivated/);
  assert.equal(await login("111111"), null);
  assert.equal(await db.session.count({ where: { userId: replacement.id } }), 0);
  await changeReplacement("REACTIVATE");
  await db.user.update({ where: { id: replacement.id }, data: { status: "SUSPENDED" } });
  await assert.rejects(login(), /Your account is suspended/);
  assert.equal(await login("111111"), null);
  await changeReplacement("REACTIVATE");
  assert.equal((await login())?.session.userId, replacement.id);
  assert.equal((await readAccount()).status, "ARCHIVED");
  assert.equal(await db.session.count({ where: { userId: draft.id } }), 0);
  const overdue = new Date(Date.now() - 180_000);
  await db.niceJobsRegistration.create({ data: { divisionId, userId: draft.id, status: automaticApprovalStatus, updatedAt: overdue } });
  assert.equal(await approveDueRegistration(db, draft.id), false);
  await db.niceJobsRegistration.update({ where: { userId: draft.id }, data: {
    status: "APPROVED", emailStatus: "QUEUED", emailRecipient: contact.email, emailNextAttemptAt: overdue } });
  let deliveries = 0;
  await createRegistrationMail(db, { NODE_ENV: "test", NICEJOBS_AUTH_FROM: "sender@example.invalid", RESEND_API_KEY: "fixture" },
    async () => { deliveries++; return Response.json({ id: "fixture" }); }).processOne(draft.id);
  assert.equal(deliveries, 0);
  console.log("Verified fresh signup and PIN sign-in after deletion, concurrent retries, isolated verification, deactivated and suspended sign-in messages, and reactivation.");

  for (const [i, legacy] of ["archived applicant", "removed user"].entries()) {
    const email = `legacy-deletion-${i}@example.invalid`, nationalNumber = `202555018${i}`;
    const profile = await db.person.create({ data: { displayName: legacy, email, metadata: draftPerson.metadata } });
    const old = await db.user.create({ data: { personId: profile.id, email, jobsPhone: "+1" + nationalNumber, status: "ARCHIVED" } });
    await db.auditEvent.create({ data: { ...registration, organizationId: divisionId, entityId: old.id, actorPersonId: profile.id, actorUserId: old.id } });
    if (legacy === "removed user") await db.user.delete({ where: { id: old.id } });
    const fresh = await applicants.register({ email, nationalNumber, country: "US", displayName: "New participant", acknowledge: true });
    assert.notEqual(fresh.userId, old.id);
    assert.equal((await db.person.findUniqueOrThrow({ where: { id: profile.id } })).email, null);
    assert.notEqual((await db.user.findUniqueOrThrow({ where: { id: fresh.userId } })).personId, profile.id);
  }
  console.log("Verified reuse of contacts from archived legacy applicants and retained profiles after user deletion.");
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
