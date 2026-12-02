import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { createNiceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { createAuthenticationService } from "@server/services/auth/service";
import { createNiceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { createNiceJobsIntroMedia } from "@server/services/nicejobs/intro-media";
import { prepareNiceJobsAdmin } from "@server/services/nicejobs/provision-admin";
import { requirePortalAccess } from "@server/services/portals/policy";

export async function checkAdminInvitation(db: PrismaClient, divisionId: string, otherDivisionId: string, secret: string) {
  const contact = { name: "Invited administrator", email: "invited-admin@example.invalid", phone: "+12025550166" };
  const [appointment, repeated] = await Promise.all([prepareNiceJobsAdmin(db, contact), prepareNiceJobsAdmin(db, contact)]);
  assert.deepEqual(appointment, repeated);
  assert.equal(appointment.active, false);
  await assert.rejects(prepareNiceJobsAdmin(db, { ...contact, email: "conflicting-admin@example.invalid" }));
  await assert.rejects(prepareNiceJobsAdmin(db, { ...contact, phone: "+12025550167" }));
  const received: { id: string; code: string }[] = [];
  const invite = createNiceJobsDirectorInvite(db, {
    env: { APP_ORIGIN: "https://nicejobs.online", NICEJOBS_EMAIL_AUTH_ENABLED: "true", NICEJOBS_OTP_SECRET: secret,
      NICEJOBS_AUTH_FROM: "sender@example.invalid", RESEND_API_KEY: "local-mock-transport" },
    sendEmail: async message => { assert.equal(message.email, contact.email); assert.equal(message.verificationMethod, "EMAIL"); received.push(message); return "mock-email"; },
    sendSms: async () => { throw new Error("Email-only admin activation attempted SMS delivery"); },
  });
  const { userId } = appointment;
  const sent = await invite.sendOperatorEmailInvite(userId);
  assert.equal(new URL(sent.activationUrl).searchParams.get("method"), "email");
  await invite.sendOperatorEmailInvite(userId);
  assert.equal(received.length, 1);
  const [{ id, code }] = received;
  const fields = { challengeId: id, code, pin: "517293", confirmPin: "517293" };
  await assert.rejects(invite.activate(fields));
  await assert.rejects(invite.activateWithEmail({ ...fields, code: code === "123456" ? "123457" : "123456" }));
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: userId } })).status, "INACTIVE");
  await invite.activateWithEmail(fields);
  await assert.rejects(invite.activateWithEmail(fields));
  assert.deepEqual(await prepareNiceJobsAdmin(db, contact), { userId, active: true });
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  assert.ok(user.emailVerifiedAt);
  assert.equal(user.jobsPhoneVerifiedAt, null);
  const access = await requirePortalAccess(db, userId, "jobs");
  assert.equal(access.directorAppointment, true);
  assert.ok(access.ctx.grants.every(g => g.organizationId === divisionId && !g.includeDescendants && g.scope !== "GLOBAL"));
  assert.deepEqual(access.ctx.organizationIds("nicejobs.staff.access.manage"), [divisionId]);
  assert.deepEqual(access.ctx.organizationIds("boss.access"), []);
  await assert.rejects(access.ctx.requireAccess("nicejobs.command.read", { organizationId: otherDivisionId }));
  const nav = await createNiceJobsControlPanel(db).navigation(userId, { divisionId });
  assert.deepEqual(nav.groups.flatMap(group => group.entries.map(e => e.view)), niceJobsControlGroups.flatMap(group => group.entries.map(e => e[0])));
  assert.equal((await createNiceJobsIntroMedia(db).listForBoss(userId)).organizationId, divisionId);
  const auth = createAuthenticationService(db);
  const session = await auth.loginJobsPin({ country: "US", nationalNumber: "2025550166", pin: fields.pin }, secret);
  assert.ok(session);
  const suspension = await db.membership.updateMany({ where: { personId: user.personId!, organizationId: divisionId,
    scopeKey: "hr-nicejobs-director", status: "ACTIVE" }, data: { status: "SUSPENDED" } });
  assert.equal(suspension.count, 1);
  await assert.rejects(prepareNiceJobsAdmin(db, contact));
  await assert.rejects(requirePortalAccess(db, userId, "jobs"));
  console.log("Verified email-only administrator activation, sign-in, workspace permissions and division isolation.");
}
