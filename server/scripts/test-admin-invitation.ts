import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { createNiceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { createAuthenticationService } from "@server/services/auth/service";
import { createNiceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { createNiceJobsIntroMedia } from "@server/services/nicejobs/intro-media";
import { prepareNiceJobsAdmin } from "@server/services/nicejobs/provision-admin";
import { requirePortalAccess } from "@server/services/portals/policy";
import { createAccessContext, createNiceJobsAccessContext, createNiceJobsFinanceAccessContext } from "@server/services/authorization/engine";
import { niceJobsPlatformPermissions } from "@server/services/authorization/registry";
import { readFile } from "node:fs/promises";
import { createFinanceService } from "@server/services/nicejobs/finance";
import { createTrackerParticipants } from "@server/services/nicejobs/tracker-participants";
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
  // These shared workspaces no longer have standalone entries in the NICEJOBS console.
  const consolidatedViews = new Set([
    "applications", "content-management", "my-reviews", "onboarding",
    "programme-admissions", "programme-management", "training-management",
  ]);
  const expectedViews = niceJobsControlGroups.flatMap(group => group.entries.map(([view]) => view))
    .filter(view => !consolidatedViews.has(view));
  assert.deepEqual(nav.groups.flatMap(group => group.entries.map(entry => entry.view)), expectedViews);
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
  const product = await db.product.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: companyId, slug: "nice-jobs" } } });
  const legacy = await db.niceJobsVersion.create({ data: { number: 1, title: "Academic Advisor archive fixture",
    template: { create: { companyId, productId: product.id, code: "LEGACY-ADMIN-TEST" } }, areas: { create: { divisionId } } } });
  const jobs = createNiceJobsService(db);
  const archiveJob = { id: legacy.id, revision: 0, to: "ARCHIVED", reason: "Close test draft" };
  const owner = await db.niceJobsPlatformOwner.findUniqueOrThrow({ where: { productId: product.id } });
  assert.equal(owner.userId, userId);
  // Exercise the upgrade path with an administrator created before platform ownership existed.
  await db.niceJobsPlatformOwner.delete({ where: { productId: product.id } });
  const migration = await readFile("models/prisma/migrations/20261217020000_nicejobs_platform_owner/migration.sql", "utf8");
  await db.$executeRawUnsafe(migration.slice(migration.indexOf('INSERT INTO')));
  assert.equal((await db.niceJobsPlatformOwner.findUniqueOrThrow({ where: { productId: product.id } })).membershipId, owner.membershipId);
  const scoped = await createNiceJobsAccessContext(userId, db);
  assert.ok(scoped.isNiceJobsOwner);
  for (const { key } of niceJobsPlatformPermissions) await scoped.requireAccess(key, { organizationId: otherDivisionId });
  const posting = { postingKey: crypto.randomUUID(), revision: 0, title: "Academic Advisor", divisionId: otherDivisionId,
    engagement: "PERFORMANCE_BASED", description: "Help applicants choose a programme.",
    terms: { companyName: "AIRA Skill City", workArrangement: "REMOTE", location: "India", compensation: "Per admission",
      eligibility: "Open to all participants", incentives: "", roles: [{ id: crypto.randomUUID(), title: "Academic Advisor",
        incentive: "500 per admission", slots: 30 }] } };
  const draft = await jobs.savePosting(userId, { ...posting, intent: "draft" });
  const published = await jobs.savePosting(userId, { ...posting, id: draft.id, intent: "publish" });
  assert.equal(published.id, draft.id);
  const version = (await jobs.detail(userId, draft.id)).version;
  assert.equal(version.status, "PUBLISHED");
  assert.equal(JSON.parse(version.configuration!).opportunity.reportingManager.personId, user.personId);
  const finance = await createNiceJobsFinanceAccessContext(userId, db);
  await finance.requireAccess("nicejobs.finance.wallet.post", { organizationId: otherDivisionId });
  await finance.requireAccess("approval.decide", { organizationId: otherDivisionId });
  const options = await createFinanceService(db).options(userId);
  assert.ok(options.capabilities[otherDivisionId].includes("wallet.adjust"));
  const corporate = await createAccessContext(userId, db);
  for (const key of ["membership.manage", "nicejobs.job.archive", "nicejobs.finance.wallet.post", "approval.decide"])
    await assert.rejects(corporate.requireAccess(key, { organizationId: otherDivisionId }));
  for (const key of ["boss.access", "membership.manage", "startup.finance.approve.all"])
    await assert.rejects(scoped.requireAccess(key, { organizationId: companyId }));
  const parent = (await db.organization.findUniqueOrThrow({ where: { id: companyId } })).parentId;
  if (parent) await assert.rejects(scoped.requireAccess("nicejobs.job.archive", { organizationId: parent }));
  assert.equal((await jobs.detail(userId, legacy.id)).capabilities.archive, true);
  await jobs.changeJob(userId, archiveJob, true);
  const tracker = createTrackerParticipants(db);
  const programme = await db.program.create({ data: { name: "Owner programme", slug: "test-owner-programme", companyOrganizationId: companyId,
    organizationId: otherDivisionId, productId: product.id, status: "ACTIVE" } });
  const author = await db.user.create({ data: { email: "register-author@example.invalid" } });
  const learner = await db.niceJobsTrackerParticipant.create({ data: { programmeId: programme.id, ownerId: author.id,
    requestId: crypto.randomUUID(), name: "Learner", status: "ENQUIRY" } });
  assert.ok((await tracker.read(userId, { editId: learner.id })).editing);
  await tracker.save(userId, { intent: "update", id: learner.id, revision: 0, programmeId: programme.id, name: "Learner",
    phone: "", email: "", notes: "", status: "CONTACTED" });
  assert.equal((await db.niceJobsTrackerParticipant.findUniqueOrThrow({ where: { id: learner.id } })).ownerId, author.id);
  const suspension = await db.membership.updateMany({ where: { personId: user.personId!, organizationId: divisionId,
    scopeKey: "hr-nicejobs-director", status: "ACTIVE" }, data: { status: "SUSPENDED" } });
  assert.equal(suspension.count, 1);
  await assert.rejects(jobs.savePosting(userId, { ...posting, postingKey: crypto.randomUUID(), intent: "publish" }), /Access denied/);
  assert.equal((await (await createNiceJobsAccessContext(userId, db)).decide("nicejobs.job.archive", { organizationId: companyId })).allowed, false);
  await assert.rejects(prepareNiceJobsAdmin(db, contact));
  await assert.rejects(requirePortalAccess(db, userId, "jobs"));
  await assert.rejects(control.updateRegistry(userId, { kind: "create-brand", ...scope, name: "Suspended Admin Studio" }));
  console.log("Verified administrator activation, platform ownership, job publishing across divisions, programme admissions, Finance and suspension.");
}
