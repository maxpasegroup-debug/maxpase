import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { createNiceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { createAuthenticationService } from "@server/services/auth/service";
import { createNiceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { createNiceJobsIntroMedia } from "@server/services/nicejobs/intro-media";
import { prepareNiceJobsAdmin } from "@server/services/nicejobs/provision-admin";
import { requirePortalAccess } from "@server/services/portals/policy";
import { createAccessContext } from "@server/services/authorization/engine";
import { niceJobsCompanyPermissions } from "@server/services/authorization/registry";
import { createAdminPermissions } from "@server/services/nicejobs/admin-permissions";
import { createNiceJobsService } from "@server/services/nicejobs/service";

export async function checkAdminInvitation(db: PrismaClient, divisionId: string, otherDivisionId: string, secret: string) {
  const contact = { name: "Invited administrator", email: "invited-admin@example.invalid", phone: "+12025550166" };
  const [appointment, repeated] = await Promise.all([prepareNiceJobsAdmin(db, contact), prepareNiceJobsAdmin(db, contact)]);
  assert.deepEqual(appointment, repeated);
  assert.equal(appointment.active, false);
  await assert.rejects(prepareNiceJobsAdmin(db, { ...contact, email: "conflicting-admin@example.invalid" }));
  await assert.rejects(prepareNiceJobsAdmin(db, { ...contact, phone: "+12025550167" }));
  await assert.rejects(prepareNiceJobsAdmin(db, { name: "Second administrator", email: "second-admin@example.invalid", phone: "+12025550167" }), /administrator already exists/);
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
  const control = createNiceJobsControlPanel(db);
  const nav = await control.navigation(userId, { divisionId });
  assert.deepEqual(nav.groups.flatMap(group => group.entries.map(e => e.view)), niceJobsControlGroups.flatMap(group => group.entries.map(e => e[0])));
  const brands = await control.companyRegistry(userId);
  assert.ok(brands.canCreateBrand);
  const niceJobsBrand = await db.brand.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: brands.companyId, slug: "nice-jobs" } } });
  assert.ok(brands.brands.find(brand => brand.id === niceJobsBrand.id)?.canEdit);
  const scope = { companyId: brands.companyId, divisionId };
  const name = "Invited Admin Studio";
  await control.updateRegistry(userId, { kind: "create-brand", ...scope, name });
  const own = (await control.companyRegistry(userId, scope)).brands.find(brand => brand.name === name);
  assert.ok(own?.canEdit);
  const edit = { kind: "brand", ...scope, brandId: own.id, expected: own.expected, name: "Renamed Admin Studio" };
  await assert.rejects(control.updateRegistry(userId, { ...edit, divisionId: otherDivisionId }));
  await assert.rejects(control.updateRegistry(userId, { ...edit, name: niceJobsBrand.name.toUpperCase() }), /name is unavailable/i);
  await control.updateRegistry(userId, edit);
  await assert.rejects(control.updateRegistry(userId, { ...edit, name: "Stale edit" }), /changed/i);
  assert.equal((await control.companyRegistry(userId)).brands.find(brand => brand.id === own.id)?.name, edit.name);
  await control.updateRegistry(userId, { kind: "create-brand", ...scope, name });
  const replacement = (await control.companyRegistry(userId, scope)).brands.find(brand => brand.name === name);
  assert.ok(replacement?.canEdit && replacement.id !== own.id);
  assert.equal((await createNiceJobsIntroMedia(db).listForBoss(userId)).organizationId, divisionId);
  const auth = createAuthenticationService(db);
  const session = await auth.loginJobsPin({ country: "US", nationalNumber: "2025550166", pin: fields.pin }, secret);
  assert.ok(session);
  const companyId = brands.companyId;
  const permissions = createAdminPermissions(db);
  const ownAccess = (await permissions.read(userId)).accounts[0];
  assert.equal(ownAccess.canChange, false);
  assert.deepEqual(ownAccess.approved, []);
  const product = await db.product.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: companyId, slug: "nice-jobs" } } });
  const legacy = await db.niceJobsVersion.create({ data: { number: 1, title: "Academic Advisor archive fixture",
    template: { create: { companyId, productId: product.id, code: "LEGACY-ADMIN-TEST" } }, areas: { create: { divisionId } } } });
  const jobs = createNiceJobsService(db);
  const archiveJob = { id: legacy.id, revision: 0, to: "ARCHIVED", reason: "Close test draft" };
  assert.equal((await jobs.detail(userId, legacy.id)).capabilities.archive, false);
  await assert.rejects(jobs.changeJob(userId, archiveJob, true));
  const grant = { membershipId: ownAccess.id, expected: ownAccess.expected, operation: "GRANT_COMPANY", confirmed: true, reason: "Test company-wide job administration" };
  await assert.rejects(permissions.change(userId, grant));
  const actor = await db.user.create({ data: { email: "permission-manager@example.invalid", person: { create: { displayName: "Permission manager" } } } });
  const permissionKeys = [...niceJobsCompanyPermissions.map(p => p.key), "membership.manage", "membership.assign_role", "membership.scope.manage", "permission.assign"];
  const authority = await db.role.create({ data: { name: "Company access manager", key: "test-company-access-manager", organizationId: companyId,
    permissions: { create: permissionKeys.map(key => ({ permission: { connect: { key } } })) } } });
  await db.membership.create({ data: { personId: actor.personId!, organizationId: companyId, scope: "DESCENDANTS", roles: { create: { roleId: authority.id } } } });
  if (process.argv.includes("--railway-approval")) {
    const { checkRailwayApproval } = await import("./test-railway-approval");
    await checkRailwayApproval(db, userId, session.session.id, companyId, ownAccess.id, actor.id);
    return;
  }
  assert.ok((await permissions.read(actor.id)).accounts.some(row => row.id === ownAccess.id && row.canChange));
  await assert.rejects(permissions.change(actor.id, { ...grant, confirmed: false }));
  // A partial manager cannot delegate the entire bundle.
  const archive = await db.permission.findUniqueOrThrow({ where: { key: "nicejobs.job.archive" } });
  await db.rolePermission.delete({ where: { roleId_permissionId: { roleId: authority.id, permissionId: archive.id } } });
  await assert.rejects(permissions.change(actor.id, grant));
  await db.rolePermission.create({ data: { roleId: authority.id, permissionId: archive.id } });
  await permissions.change(actor.id, grant);
  assert.equal((await jobs.detail(userId, legacy.id)).capabilities.archive, true);
  await jobs.changeJob(userId, archiveJob, true);
  assert.equal((await db.niceJobsTemplate.findUniqueOrThrow({ where: { id: legacy.templateId } })).status, "ARCHIVED");
  const scoped = await createAccessContext(userId, db);
  for (const { key } of niceJobsCompanyPermissions) await scoped.requireAccess(key, { organizationId: companyId });
  await scoped.requireAccess("nicejobs.job.archive", { organizationId: otherDivisionId });
  for (const key of ["boss.access", "membership.manage", "startup.finance.approve.all"]) {
    await assert.rejects(scoped.requireAccess(key, { organizationId: companyId }));
  }
  const parent = (await db.organization.findUniqueOrThrow({ where: { id: companyId } })).parentId;
  if (parent) await assert.rejects(scoped.requireAccess("nicejobs.job.archive", { organizationId: parent }));
  await assert.rejects(permissions.change(actor.id, { ...grant, operation: "REVOKE_COMPANY" }));
  const [granted] = (await permissions.read(userId)).accounts;
  assert.equal(granted.approved.length, niceJobsCompanyPermissions.length);
  await permissions.change(actor.id, { ...grant, operation: "REVOKE_COMPANY", expected: granted.expected });
  assert.equal((await (await createAccessContext(userId, db)).decide("nicejobs.job.archive", { organizationId: companyId })).allowed, false);
  const [revoked] = (await permissions.read(userId)).accounts;
  await permissions.change(actor.id, { ...grant, expected: revoked.expected });
  assert.equal(await db.auditEvent.count({ where: { actorUserId: actor.id, entityId: ownAccess.id, action: { startsWith: "nicejobs.admin.company_access_" } } }), 3);
  const suspension = await db.membership.updateMany({ where: { personId: user.personId!, organizationId: divisionId,
    scopeKey: "hr-nicejobs-director", status: "ACTIVE" }, data: { status: "SUSPENDED" } });
  assert.equal(suspension.count, 1);
  assert.equal((await (await createAccessContext(userId, db)).decide("nicejobs.job.archive", { organizationId: companyId })).allowed, false);
  await assert.rejects(prepareNiceJobsAdmin(db, contact));
  await assert.rejects(requirePortalAccess(db, userId, "jobs"));
  await assert.rejects(control.updateRegistry(userId, { kind: "create-brand", ...scope, name: "Suspended Admin Studio" }));
  console.log("Verified administrator activation, company permission grants, revocation, audit history and appointment isolation.");
}
