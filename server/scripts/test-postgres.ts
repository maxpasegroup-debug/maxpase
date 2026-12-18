import { RequestCookies } from "@edge-runtime/cookies";
import { csrfCookie, csrfToken } from "../services/security/csrf";
import { signFormRequest } from "../services/security/form-transport";
import { niceJobsOtpEmail } from "../services/auth/resend-otp";
import assert from "node:assert/strict";
import { once } from "node:events";
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { PrismaClient } from "@prisma/client";

async function checkRateWindows(prisma: PrismaClient) {
  const { createSecurityLimiter, RateLimitError } = await import("@server/services/security/rate-limit");
  const fixed = new Date("2030-01-01T00:00:00Z");
  const consume = createSecurityLimiter(prisma, () => fixed);
  const migrated = await prisma.securityRateBucket.create({ data: { key: "imported-window", windowStart: fixed, expiresAt: new Date(fixed.getTime() + 60_000), count: 1 } });
  await consume(migrated.key, 2, 60);
  assert.equal((await prisma.securityRateBucket.findUniqueOrThrow({ where: { id: migrated.id } })).count, 2);
  const attempts = await Promise.allSettled(Array.from({ length: 12 }, () => consume("parallel-test", 4, 3600)));
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 4);
  for (const result of attempts) {
    if (result.status === "rejected") assert.ok(result.reason instanceof RateLimitError);
  }
  assert.equal((await prisma.securityRateBucket.findUniqueOrThrow({ where: { key_windowStart: { key: "parallel-test", windowStart: fixed } } })).count, attempts.length);
}

async function main() {
  const url = new URL(process.env.NICEJOBS_POSTGRES_URL ?? process.env.DATABASE_URL ?? "");
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("Run against a local PostgreSQL server.");
  const database = "nicejobs_test_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  await admin.query('CREATE DATABASE "' + database + '"');
  url.pathname = "/" + database;
  process.env.NICEJOBS_POSTGRES_URL = process.env.DATABASE_URL = url.href;
  process.env.NICEJOBS_WELCOME_STORAGE = "package";
  process.env.NICEJOBS_PAYOUT_DETAILS_KEY = randomBytes(32).toString("base64");
  const { prisma } = await import("@server/models/db");
  try {
    execFileSync(process.execPath, ["scripts/postgres-tool.mjs", "deploy"], { stdio: "pipe" });
    if (process.argv.includes("--rate-limit")) {
      await checkRateWindows(prisma);
      console.log("Concurrent requests and existing rate windows passed.");
      return;
    }
    execFileSync("node_modules/.bin/tsx", ["models/prisma/seed.ts"], { stdio: "pipe" });
    delete process.env.RESEND_API_KEY; // All provider calls in this fixture use an injected transport.
    const foundation = await prisma.product.findFirstOrThrow({ where: { slug: "nice-jobs" }, include: { division: true } });
    assert.equal(foundation.division?.slug, "aira-career-hub");
    if (process.argv.includes("--admin-permissions") || process.argv.includes("--platform-owner")) {
      const { checkAdminInvitation } = await import("./test-admin-invitation");
      const other = await prisma.organization.findFirstOrThrow({ where: { parentId: foundation.organizationId, type: "DIVISION", id: { not: foundation.division!.id } } });
      await checkAdminInvitation(prisma, foundation.division!.id, other.id, randomBytes(48).toString("hex"));
      return;
    }
    await assert.rejects(prisma.$executeRaw`INSERT INTO "User" (id, email, "personId", "updatedAt") VALUES ('orphan', 'orphan@example.invalid', 'missing-person', now())`);
    // Verify the appointed Director reaches the scoped workspace and loses access on revocation.
    const { requirePortalAccess } = await import("@server/services/portals/policy");
    const { workforceCommandCenter, createWorkforceCommandCenter } = await import("@server/services/nicejobs/command-center");
    const career = await prisma.organization.findUniqueOrThrow({ where: { slug: "aira-career-hub" } });
    const brand = await prisma.brand.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: career.parentId!, slug: "nice-jobs" } } });
    const person = await prisma.person.create({ data: { displayName: "Director fixture", metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE" }) } });
    const director = await prisma.user.create({ data: { email: "director@example.invalid", personId: person.id, emailVerifiedAt: new Date(), jobsPhoneVerifiedAt: new Date() } });
    const employment = await prisma.employment.create({ data: { personId: person.id, companyId: career.parentId!, status: "ACTIVE" } });
    const assignment = await prisma.hrAssignment.create({ data: { employmentId: employment.id, brandId: brand.id, designation: "Director", status: "ACTIVE", startDate: new Date() } });
    const keys = ["organization.read", "nicejobs.command.read", "nicejobs.job.read", "nicejobs.knowledge.read", "nicejobs.knowledge.manage", "nicejobs.workspace.read", "nicejobs.application.read", "nicejobs.management.review", "nicejobs.management.approve", "nicejobs.management.reject", "nicejobs.application.evaluate", "nicejobs.knowledge.publish"];
    const grants = await prisma.permission.findMany({ where: { key: { in: keys } } });
    const role = await prisma.role.create({ data: { name: "Director", key: "nicejobs-director", organizationId: career.id, permissions: { create: grants.map(g => ({ permissionId: g.id })) } } });
    await prisma.membership.create({ data: { personId: person.id, organizationId: career.id, scopeKey: "hr-nicejobs-director", roles: { create: { roleId: role.id } } } });
    if (process.argv.includes("--account-messages")) {
      const { checkAccountMessages } = await import("./test-account-messages");
      await checkAccountMessages(prisma, director.id, career.id, role.id);
      return;
    }
    if (process.argv.includes("--recipient-groups")) {
      const { checkRecipientGroups } = await import("./test-recipient-groups");
      await checkRecipientGroups(prisma, director.id, career.parentId!, career.id);
      return;
    }
    if (process.argv.includes("--directory-divisions")) {
      const { checkDirectoryDivisions } = await import("./test-directory-divisions");
      await checkDirectoryDivisions(prisma, director.id, role.id, career.parentId!, career.id, brand.id);
      return;
    }
    if (process.argv.includes("--admin-notifications")) {
      const { checkAdminNotifications } = await import("./test-admin-notifications");
      await checkAdminNotifications(prisma, director.id, role.id, career.parentId!, career.id);
      return;
    }
    if (process.argv.includes("--automatic-offers")) {
      const { checkAutomaticOffers } = await import("./test-automatic-offers");
      await checkAutomaticOffers(prisma, director.id, role.id, career.id);
      return;
    }
    if (process.argv.includes("--participant-finance")) {
      const { checkParticipantFinance } = await import("./test-participant-finance");
      const grants = await prisma.permission.findMany({ where: { key: { in: ["person.read", "nicejobs.finance.reconcile",
        "nicejobs.finance.payout.read", "nicejobs.finance.wallet.read", "nicejobs.finance.incentive.read",
        "nicejobs.finance.wallet.adjust", "nicejobs.finance.settlement.read"] } } });
      await prisma.rolePermission.createMany({ data: grants.map(p => ({ roleId: role.id, permissionId: p.id })), skipDuplicates: true });
      const finance = await checkParticipantFinance(prisma, career.parentId!, career.id, foundation.id, director.id);
      await finance.checkReceiptAndReconciliation();
      return;
    }
    if (process.argv.includes("--public-job-template")) {
      const { checkPublicJobTemplate } = await import("./test-public-job-template");
      await checkPublicJobTemplate(prisma, director.id, person.id, role.id, career.parentId!, career.id);
      return;
    }
    const { checkResourceStorage } = await import("./test-resource-storage");
    if (process.argv.includes("--advisor-training")) {
      const { checkEnrolledAdvisor } = await import("./test-advisor-training");
      await checkEnrolledAdvisor(prisma, director.id, role.id, career.parentId!, career.id, foundation.id);
      return;
    }
    await checkResourceStorage(prisma, director.id, career.id);
    const access = await requirePortalAccess(prisma, director.id, "jobs");
    assert.equal(access.directorAppointment, true);
    assert.deepEqual(access.ctx.organizationIds("nicejobs.command.read"), [career.id]);
    assert.deepEqual(access.ctx.organizationIds("boss.access"), []);
    const { employeeService } = await import("@server/services/nicejobs/employee");
    assert.deepEqual(await employeeService.navigation(director.id, access), await employeeService.navigation(director.id));
    const { niceJobsControlPanel } = await import("@server/services/nicejobs/control-panel");
    const { resolveControlWorkspace } = await import("@client/lib/nicejobs-control-navigation");
    const admin = await niceJobsControlPanel.navigation(director.id, { divisionId: career.id });
    assert.equal(resolveControlWorkspace(admin.groups, undefined, "office-admin")?.view, "office-admin");
    assert.equal(resolveControlWorkspace(admin.groups, "activation", "office-admin"), null);
    assert.equal(resolveControlWorkspace(admin.groups, "active-workforce", "office-admin"), null);
    await assert.rejects(employeeService.workforce(director.id, { divisionId: career.id }), /Workforce scope unavailable/);
    await assert.rejects(niceJobsControlPanel.navigation(director.id, { companyId: "unrelated-company" }));
    const overview = await workforceCommandCenter.executiveOverview(director.id, { divisionId: career.id });
    const isoDay = overview.asOf.toISOString().slice(0, 10);
    assert.deepEqual(overview.outcomes, { analytics: { from: isoDay.slice(0, 7) + "-01", to: isoDay, interval: "Daily", error: null, mission: null, liability: null, eligibility: null }, registration: null, onboardingCompletions: null, enquiriesGenerated: null, enquiryFunnel: null, approvedPayouts: null, financeAttention: null, incentiveLiabilities: null, activeParticipants: 0, pending: null, eligible: null, admissionTrend: null, comparison: [
      { code: "JOB-001", name: "AIRA Startup Skool", role: "Academic Advisor", assignments: 0, activePeople: 0, pending: null, eligible: null },
      { code: "JOB-DCM", name: "Nidus Academy", role: "Defence Career Mentor", assignments: 0, activePeople: 0, pending: null, eligible: null },
    ] });
    assert.equal(overview.incentiveTotals, null);
    assert.equal(overview.metrics.find(m => m.key === "workers")?.href, null);
    const otherDivision = await prisma.organization.findUniqueOrThrow({ where: { slug: "aira-labs" } });
    const personRead = await prisma.permission.findUniqueOrThrow({ where: { key: "person.read" } });
    const programRead = await prisma.permission.findUniqueOrThrow({ where: { key: "program.read" } });
    const otherRole = await prisma.role.create({ data: { name: "Registry reader", key: "registry-test-reader", organizationId: otherDivision.id, permissions: { create: [personRead, programRead].map(p => ({ permissionId: p.id })) } } });
    await prisma.membership.create({ data: { personId: person.id, organizationId: otherDivision.id, roles: { create: { roleId: otherRole.id } } } });
    const split = await niceJobsControlPanel.navigation(director.id);
    assert.equal(resolveControlWorkspace(split.groups, "active-workforce", "office-admin"), null);
    const companies = await niceJobsControlPanel.companyRegistry(director.id);
    assert.equal(companies.company, "AIRA SKILL CITY PRIVATE LIMITED");
    assert.deepEqual(companies.brands.map(b => b.id), [brand.id]);
    await assert.rejects(niceJobsControlPanel.companyRegistry(director.id, { companyId: "unrelated-company" }), /Company unavailable/);
    await assert.rejects(niceJobsControlPanel.productRegistry(director.id, { divisionId: otherDivision.id }), /Product registry unavailable/);
    for (const division of [career, otherDivision]) {
      await prisma.program.create({ data: { name: division.name + " programme", slug: division.slug, organizationId: division.id, companyOrganizationId: career.parentId! } });
    }
    const registry = await niceJobsControlPanel.productRegistry(director.id);
    assert.deepEqual(registry.products.map(p => p.name), ["Nice Jobs"]);
    assert.equal(registry.programmes, null);
    await prisma.rolePermission.createMany({ data: [personRead, programRead].map(p => ({ roleId: role.id, permissionId: p.id })) });
    const authorized = await niceJobsControlPanel.navigation(director.id, { divisionId: career.id });
    assert.equal(resolveControlWorkspace(authorized.groups, "active-workforce", "office-admin")?.view, "active-workforce");
    assert.deepEqual((await employeeService.workforce(director.id, { divisionId: career.id })).records, []);
    assert.deepEqual((await employeeService.options(director.id)).divisions.map(d => d.id), [career.id]);
    await assert.rejects(employeeService.workforce(director.id, { divisionId: otherDivision.id }), /Workforce scope unavailable/);
    assert.deepEqual((await niceJobsControlPanel.productRegistry(director.id)).programmes?.map(p => p.name), [career.name + " programme"]);

    const { updateProgrammeVacancy, publicProgrammeVacancies } = await import("@server/services/nicejobs/programme-vacancies");
    const programme = await prisma.program.findFirstOrThrow({ where: { organizationId: career.id, slug: career.slug } });
    const target = { programmeId: programme.id, divisionId: career.id };
    const setCount = (count: string, expected: string) => updateProgrammeVacancy(director.id, { ...target, count, expected });
    await assert.rejects(setCount("7", ""), /Programme unavailable/);
    const publisher = await prisma.permission.findUniqueOrThrow({ where: { key: "nicejobs.job.publish" } });
    const publicationGrant = await prisma.rolePermission.create({ data: { roleId: role.id, permissionId: publisher.id } });
    await assert.rejects(updateProgrammeVacancy(director.id, { ...target, divisionId: otherDivision.id, count: "7", expected: "" }), /Programme unavailable/);
    const otherProgramme = await prisma.program.findFirstOrThrow({ where: { slug: otherDivision.slug } });
    await assert.rejects(updateProgrammeVacancy(director.id, { ...target, programmeId: otherProgramme.id, count: "7", expected: "" }), /Programme unavailable/);
    await assert.rejects(setCount("-1", ""));
    await assert.rejects(setCount("1.5", ""));
    await setCount("7", "");
    assert.deepEqual(await publicProgrammeVacancies(), []); // Draft programmes stay private.
    const activeProgramme = await prisma.program.update({ where: { id: programme.id }, data: { status: "ACTIVE" } });
    assert.deepEqual(await publicProgrammeVacancies(), [{ programme: { id: programme.id, name: programme.name }, count: 7 }]);
    await assert.rejects(setCount("4", ""), /has changed/);
    await setCount("0", "7");
    assert.equal((await publicProgrammeVacancies())[0].count, 0);
    assert.equal((await niceJobsControlPanel.productRegistry(director.id)).programmes?.[0].vacancyCount, 0);
    await setCount("", "0");
    assert.deepEqual(await publicProgrammeVacancies(), []);
    const afterVacancies = await prisma.program.findUniqueOrThrow({ where: { id: programme.id } });
    assert.equal(afterVacancies.updatedAt.getTime(), activeProgramme.updatedAt.getTime());
    assert.equal(afterVacancies.capacity, activeProgramme.capacity);
    await prisma.rolePermission.deleteMany({ where: { roleId: publicationGrant.roleId, permissionId: publicationGrant.permissionId } });

    const { applicantAccess } = await import("@server/services/nicejobs/applicant-access");
    const { createJobsEmailAuth } = await import("@server/services/auth/jobs-email-auth");
    const { jobsRegistrationPin } = await import("@server/services/auth/jobs-pin-activation");
    const { authenticationService } = await import("@server/services/auth/service");
    const { applicationService } = await import("@server/services/nicejobs/applications");
    const { participantDashboard } = await import("@server/services/nicejobs/participant-dashboard");
    const { securityKey } = await import("@server/services/security/rate-limit");
    const { verifyDatabaseReadiness } = await import("@server/services/security/readiness");
    await verifyDatabaseReadiness(prisma);
    const secret = randomBytes(48).toString("hex");
    process.env.NICEJOBS_PIN_PEPPER = randomBytes(48).toString("hex");
    let code = "", verificationLink = "";
    const email = createJobsEmailAuth(prisma, {
      env: { NICEJOBS_EMAIL_AUTH_ENABLED: "true", NICEJOBS_OTP_SECRET: secret, NICEJOBS_AUTH_FROM: "sender@example.invalid", RESEND_API_KEY: "local-mock-provider" },
      send: async message => {
        code = message.code;
        if (message.purpose === "REGISTER") {
          const mail = await niceJobsOtpEmail(message, secret);
          verificationLink = mail.text.match(/https:\/\/\S+/)![0];
        }
        return "local-test-receipt";
      }
    });
    const contact = { country: "US", nationalNumber: "2025550147" };
    const applicant = await applicantAccess.register({ ...contact, displayName: "Database Test", email: "fixture@example.invalid", acknowledge: true });
    const leadPool = await prisma.permission.findUniqueOrThrow({ where: { key: "nicejobs.lead.pool.read" } });
    const reconcile = await prisma.permission.findUniqueOrThrow({ where: { key: "nicejobs.finance.reconcile" } });
    await prisma.rolePermission.createMany({ data: [
      { roleId: role.id, permissionId: leadPool.id }, { roleId: otherRole.id, permissionId: reconcile.id },
    ] });
    assert.equal((await workforceCommandCenter.executiveOverview(director.id)).outcomes.enquiryFunnel, null,
      "Lead and admission permissions in different divisions do not grant funnel access");
    const outcomePermissions = await prisma.permission.findMany({ where: { key: { in: ["audit.read", "nicejobs.finance.reconcile", "nicejobs.onboarding.read", "nicejobs.finance.payout.read"] } } });
    await prisma.rolePermission.createMany({ data: outcomePermissions.map(p => ({ roleId: role.id, permissionId: p.id })) });
    const readOutcomes = async (dates: { from?: string; to?: string } = {}) =>
      (await workforceCommandCenter.executiveOverview(director.id, { divisionId: career.id }, dates)).outcomes;
    const firstOutcomes = await readOutcomes();
    assert.equal(firstOutcomes.onboardingCompletions, 0);
    assert.equal(firstOutcomes.enquiriesGenerated, 0);
    assert.ok(firstOutcomes.enquiryFunnel);
    assert.deepEqual([firstOutcomes.enquiryFunnel.enquiries, firstOutcomes.enquiryFunnel.recorded, firstOutcomes.enquiryFunnel.verified], [0, 0, 0]);
    assert.deepEqual(firstOutcomes.approvedPayouts, []);
    assert.deepEqual(firstOutcomes.financeAttention, { incentives: null, adjustments: null, settlements: null, payouts: 0, exceptions: 0 });
    assert.equal(firstOutcomes.incentiveLiabilities, null);
    assert.equal(firstOutcomes.pending, 0);
    assert.equal(firstOutcomes.eligible, 0);
    assert.equal(firstOutcomes.registration?.total, 1);
    assert.equal(firstOutcomes.registration.thisMonth, 1);
    assert.equal(firstOutcomes.registration.selectedCount, 1);
    const signup = { action: "nicejobs.applicant.registered", entityType: "User", entityId: "historical-signup", organizationId: career.id, result: "SUCCESS" as const };
    const midnight = new Date("2001-01-01T00:00:00Z");
    await prisma.auditEvent.createMany({ data: [
      { ...signup, createdAt: new Date(midnight.getTime() - 1) },
      { ...signup, createdAt: midnight },
      { ...signup, entityId: "signup-at-midnight", createdAt: midnight },
      { ...signup, entityId: "signup-next-day", createdAt: new Date(midnight.getTime() + 86400000) },
      { ...signup, entityId: "another-division", organizationId: otherDivision.id, createdAt: midnight },
      { ...signup, entityId: "signup-failed", result: "FAILURE", createdAt: midnight },
    ] });
    const historical = createWorkforceCommandCenter(prisma, () => midnight);
    const defaultRegistration = (await historical.executiveOverview(director.id)).outcomes.registration;
    assert.equal(defaultRegistration?.total, 0, "Signup events without a surviving account count only in historical trends");
    assert.equal(defaultRegistration.thisMonth, 1);
    assert.equal(defaultRegistration.selectedCount, 1);
    assert.equal(defaultRegistration.recentWeeks.length, 6);
    assert.deepEqual(defaultRegistration.recentWeeks.map(week => week.count), [0, 0, 0, 0, 0, 2]);
    assert.equal(defaultRegistration.recentWeeks[0].from, "2000-11-21");
    assert.deepEqual(defaultRegistration.recentWeeks.at(-1), { from: "2000-12-26", to: "2001-01-01", count: 2 });
    assert.deepEqual(defaultRegistration.buckets, [{ from: "2001-01-01", to: "2001-01-01", count: 1 }]);
    const previous = (await historical.executiveOverview(director.id, {}, { from: "2000-12-30", to: "2000-12-31" })).outcomes.registration;
    assert.equal(previous?.selectedCount, 1);
    assert.equal(previous.total, 0);
    assert.deepEqual(previous.recentWeeks, defaultRegistration.recentWeeks);
    assert.deepEqual(previous.buckets, [
      { from: "2000-12-30", to: "2000-12-30", count: 0 },
      { from: "2000-12-31", to: "2000-12-31", count: 1 },
    ]);
    const acrossYears = (await historical.executiveOverview(director.id, {}, { from: "2000-01-01", to: "2001-01-01" })).outcomes.registration;
    assert.equal(acrossYears?.interval, "Monthly");
    assert.equal(acrossYears.selectedCount, 2);
    assert.deepEqual(acrossYears.buckets.filter(b => b.count), [
      { from: "2000-12-01", to: "2000-12-31", count: 1 },
      { from: "2001-01-01", to: "2001-01-01", count: 1 },
    ]);
    const { challengeId } = await email.beginRegistration(applicant.userId);
    const verified = await email.completeRegistration({ challengeId, code }, secret);
    assert.equal(verified.session.userId, applicant.userId);
    const consumedLink = new URLSearchParams(new URL(verificationLink).hash.slice(1)).get("verify");
    await assert.rejects(email.completeRegistration({ token: consumedLink }, secret));
    const pin = "390572";
    await jobsRegistrationPin(applicant.userId, verified.session.id, { pin, confirmPin: pin, acceptLegal: true });
    const login = await authenticationService.loginJobsPin({ ...contact, pin }, secret);
    assert.ok(login);
    assert.equal((await authenticationService.validate(login.token, secret, "jobs"))?.userId, applicant.userId);
    const {changeParticipantPin} = await import("@server/services/auth/jobs-pin-activation");
    const currentSession = await authenticationService.validate(login.token,secret,"jobs");
    await assert.rejects(changeParticipantPin(applicant.userId,currentSession!.sessionId,{currentPin:"123456",pin:"829371",confirmPin:"829371"}));
    await changeParticipantPin(applicant.userId,currentSession!.sessionId,{currentPin:pin,pin:"829371",confirmPin:"829371"});
    assert.equal(await prisma.session.count({where:{userId:applicant.userId}}),1);
    await changeParticipantPin(applicant.userId,currentSession!.sessionId,{currentPin:"829371",pin,confirmPin:pin});
    const dashboard = await participantDashboard.context(applicant.userId);
    assert.equal(dashboard.account.email, "fixture@example.invalid");
    assert.equal(dashboard.navigation.status, "AVAILABLE");
    assert.equal(dashboard.notifications.status, "AVAILABLE");
    const { participantAccount } = await import("@server/services/nicejobs/participant-account");
    const request = {type:"request",key:randomUUID(),subject:"Training access",message:"Please check the assigned training record."};
    await participantAccount.save(applicant.userId, request);
    await participantAccount.save(applicant.userId, request);
    const myRequests = await participantAccount.list(applicant.userId);
    assert.equal(myRequests.length, 1);
    assert.equal(myRequests[0].subject, request.subject);
    await assert.rejects(participantAccount.save(applicant.userId, {type:"resolve",id:myRequests[0].id,response:"Resolved"}));
    await assert.rejects(participantAccount.list(applicant.userId,true));
    await assert.rejects(participantAccount.save(applicant.userId, {...request,subject:"Changed retry"}));
    await participantAccount.save(applicant.userId, {type:"profile",name:"Database Test",timezone:"Asia/Kolkata",language:"ml"}, ["en","ml"]);
    assert.equal((await participantDashboard.context(applicant.userId)).account.introductionLanguage,"ml");
    const verifiedAccess = await requirePortalAccess(prisma, applicant.userId, "jobs");
    assert.deepEqual(await employeeService.navigation(applicant.userId, verifiedAccess), dashboard.navigation.data);
    const workspace = await participantDashboard.candidateSpace(applicant.userId);
    assert.deepEqual(await participantDashboard.candidateSpace(applicant.userId, {
      canLearn: dashboard.navigation.data?.training.own, participantId: dashboard.account.participantId
    }), workspace);
    assert.equal(workspace.applications.status, "AVAILABLE");
    assert.equal(workspace.learning.status, "UNAUTHORIZED");
    assert.equal(workspace.participantId.status, "AVAILABLE");
    assert.equal((await applicationService.publicOpportunities({ kind: "jobs" })).records.length, 0);
    // Exercise the human appeal on a submitted launch application in this disposable database.
    const product = await prisma.product.findUniqueOrThrow({ where: { organizationId_slug: { organizationId: career.parentId!, slug: "nice-jobs" } } });
    const template = await prisma.niceJobsTemplate.create({ data: { productId: product.id, companyId: career.parentId!, code: "JOB-001" } });
    const version = await prisma.niceJobsVersion.create({ data: { templateId: template.id, number: 1, title: "Academic Advisor", areas: { create: { divisionId: career.id } } } });
    const account = await prisma.user.findUniqueOrThrow({ where: { id: applicant.userId } });
    const application = await prisma.niceJobsApplication.create({ data: { candidateId: account.personId!, creatorUserId: account.id, companyId: career.parentId!, divisionId: career.id, versionId: version.id, status: "SUBMITTED" } });
    const appeal = { reference: application.reference, action: "APPEAL", reason: "Please review the recorded deadline.", revision: 0 };
    const filed = await applicationService.mutate(account.id, appeal);
    assert.equal(filed.status, "SUBMITTED");
    assert.deepEqual((await workforceCommandCenter.overview(director.id)).appeals.map(a => a.reference), [application.reference]);
    await assert.rejects(applicationService.mutate(account.id, { ...appeal, revision: filed.revision }));
    const response = { reference: application.reference, revision: filed.revision, action: "ANSWER_APPEAL", reason: "The reviewer will contact you to agree on an extension." };
    await assert.rejects(applicationService.mutate(account.id, response));
    const answered = await applicationService.mutate(director.id, response);
    assert.equal(answered.status, "SUBMITTED");
    assert.deepEqual((await workforceCommandCenter.overview(director.id)).appeals, []);
    const history = await prisma.niceJobsApplicationHistory.findMany({ where: { applicationId: application.id }, orderBy: { revision: "asc" } });
    assert.deepEqual(history.map(entry => entry.action), ["APPEAL", "ANSWER_APPEAL"]);
    await authenticationService.revoke(login.token, secret, "jobs");
    assert.equal(await authenticationService.validate(login.token, secret, "jobs"), null);
    const { createApp } = await import("../app");
    const listener = createApp().listen(0, "127.0.0.1");
    try {
      await once(listener, "listening");
      const address = listener.address();
      assert.ok(address && typeof address === "object");
      const origin = "http://127.0.0.1:" + address.port;
      const forms = origin + "/api/jobs/forms/portal/";
      async function internalForm(url: string, init: RequestInit) {
        const headers = new Headers(init.headers);
        headers.set("x-nicejobs-form-proof", await signFormRequest(new URL(url).pathname));
        return fetch(url, { ...init, headers });
      }
      const loginBody = new URLSearchParams({ ...contact, pin });
      assert.equal((await fetch(origin + "/api/ready")).status, 200);
      assert.equal((await fetch(forms + "jobs-phone-login", {
        method: "POST", headers: { origin: "https://example.invalid" }, body: loginBody
      })).status, 403);
      const introductions = await (await fetch(origin + "/intro-media")).json() as { items: { languageCode: string; mediaType: string }[] };
      assert.deepEqual(introductions.items.map(item => item.languageCode).sort(), ["en", "hi", "kn", "ml", "ta"]);
      for (const { languageCode } of introductions.items) {
        const media = await fetch(origin + "/intro-media/" + languageCode + "/media", { headers: { Range: "bytes=0-127" } });
        assert.equal(media.status, 206);
        assert.equal(media.headers.get("content-type"), "audio/mpeg");
        assert.equal((await media.arrayBuffer()).byteLength, 128);
      }
      const introEndpoint = origin + "/intro-session";
      const csrfPair = csrfCookie + "=" + randomBytes(32).toString("hex");
      const tokenHeaders = { "Content-Type": "application/json", origin, cookie: csrfPair, "x-csrf-token": csrfToken(new RequestCookies(new Headers({ cookie: csrfPair }))) };
      assert.equal((await fetch(introEndpoint, { method: "POST", headers: { origin }, body: "{}" })).status, 403);
      assert.equal((await fetch(forms + "jobs-phone-login", { method: "POST", headers: { origin }, body: loginBody })).status, 404);
      let introductionCookie = "";
      for (const status of ["SKIPPED", "ENDED"]) {
        const languageCode = status === "ENDED" ? "en" : "kn";
        const start = await fetch(introEndpoint, { method: "POST", headers: tokenHeaders, body: JSON.stringify({ languageCode }) });
        assert.equal(start.status, 200);
        const session = await start.json() as { durationSeconds: number; canSkip: boolean };
        const cookie = start.headers.getSetCookie()[0].split(";")[0];
        if (status === "ENDED") {
          const playing = await prisma.niceJobsIntroPlaybackSession.findFirstOrThrow({ where: { languageCode }, orderBy: { createdAt: "desc" } });
          await prisma.niceJobsIntroPlaybackSession.update({ where: { id: playing.id }, data: { status: "PLAYING", creditedSeconds: session.durationSeconds - 4, lastPositionSeconds: session.durationSeconds - 4, lastHeartbeatAt: new Date(Date.now() - 4000) } });
        }
        const position = status === "SKIPPED" ? 0 : session.durationSeconds;
        const finish = await fetch(introEndpoint, { method: "PATCH", headers: { ...tokenHeaders, cookie: csrfPair + "; " + cookie }, body: JSON.stringify({ status, position }) });
        assert.equal(session.canSkip, true);
        assert.equal(finish.status, 200);
        assert.deepEqual(await finish.json(), { complete: true });
        introductionCookie = finish.headers.getSetCookie().find(value => value.startsWith("nicejobs_intro_complete="))!.split(";")[0];
        assert.ok(introductionCookie);
        const saved = await prisma.niceJobsIntroPlaybackSession.findFirstOrThrow({ where: { languageCode }, orderBy: { createdAt: "desc" } });
        assert.equal(saved.status, status === "SKIPPED" ? "SKIPPED" : "COMPLETED");
      }
      const introduction = await prisma.niceJobsPortalIntroduction.findFirstOrThrow({ where: { languageCode: "en" } });
      await prisma.niceJobsPortalIntroduction.update({ where: { id: introduction.id }, data: {
        publishedMediaType: "VIDEO", publishedMediaFileId: "nicejobs:introduction:en:video:v1", publishedThumbnailFileId: null
      } });
      execFileSync("node_modules/.bin/tsx", ["models/prisma/seed.ts"], { stdio: "pipe" });
      const refreshed = await (await fetch(origin + "/intro-media")).json() as typeof introductions;
      assert.equal(refreshed.items.find(item => item.languageCode === "en")?.mediaType, "AUDIO");
      assert.equal((await fetch(origin + "/intro-media/en/media")).headers.get("content-type"), "audio/mpeg");
      await prisma.niceJobsPortalIntroduction.update({ where: { id: introduction.id }, data: { publishedAt: null, publishedMediaFileId: "nicejobs:introduction:en:v1", publishedDurationSeconds: 14 } });
      execFileSync("node_modules/.bin/tsx", ["models/prisma/seed.ts"], { stdio: "pipe" });
      const migrated = await prisma.niceJobsPortalIntroduction.findUniqueOrThrow({ where: { id: introduction.id } });
      assert.equal(migrated.publishedDurationSeconds, 127);
      assert.equal(migrated.publishedMediaFileId, "nicejobs:introduction:en:v2");
      assert.equal((await fetch(origin + "/intro-media/en/media")).status, 404);
      const oldLogin = await fetch(origin + "/boss/login", { redirect: "manual" });
      assert.equal(oldLogin.status, 302);
      assert.equal(oldLogin.headers.get("location"), "/admin");
      for (const prefix of ["/api/jobs/forms", "/api/management/forms"]) {
        const removed = await fetch(origin + prefix + "/management-auth/boss-login", {
          method: "POST", headers: { origin }, body: new URLSearchParams()
        });
        assert.equal(removed.status, 404);
      }
      const signedIn = await internalForm(forms + "jobs-phone-login", {
        method: "POST", headers: { origin }, body: loginBody, redirect: "manual"
      });
      assert.equal(signedIn.status, 303);
      assert.equal(signedIn.headers.get("location"), "/sites/jobs/gateway");
      const cookie = signedIn.headers.getSetCookie().find(value => value.startsWith("nice_jobs_session="));
      assert.ok(cookie && /HttpOnly/i.test(cookie));
      const sessionCookie = cookie.split(";")[0];
      const token = sessionCookie.slice("nice_jobs_session=".length);
      const { config } = await import("../config");
      assert.equal((await authenticationService.validate(token, config.AUTH_SECRET, "jobs"))?.userId, applicant.userId);
      const { hashJobsPin } = await import("../services/auth/jobs-pin");
      const { createContext, requests } = await import("../http/context");
      const { getPortalSession, getWorkspacePortalSession } = await import("../services/portals/session");
      const { siteById } = await import("../services/portals/sites");
      const { jobsAdminCookie, jobsWorkspaceHeader } = await import("../services/portals/jobs-workspace");
      const { checkRegistrationWorkflow } = await import("./test-registration-workflow");
      await checkRegistrationWorkflow(prisma, applicant.userId, director.id, () =>
        requests.run(createContext(new Headers({ cookie: sessionCookie })), async () => !!await getWorkspacePortalSession(siteById("jobs")!)));
      const adminForms = origin + "/api/jobs/admin/forms/portal/";
      await prisma.user.update({ where: { id: director.id }, data: { jobsPhone: "+12025550169", jobsPinHash: await hashJobsPin(pin) } });
      const adminLogin = () => internalForm(adminForms + "jobs-phone-login", { method: "POST", redirect: "manual",
        headers: { origin, cookie: sessionCookie }, body: new URLSearchParams({ country: "US", nationalNumber: "2025550169", pin }) });
      const signedAdmin = await adminLogin();
      assert.equal(signedAdmin.headers.get("location"), "/sites/jobs/admin");
      const adminCookie = signedAdmin.headers.getSetCookie().find(value => value.startsWith(jobsAdminCookie + "="))?.split(";")[0];
      assert.ok(adminCookie);
      assert.equal(signedAdmin.headers.getSetCookie().length, 1);
      const adminToken = adminCookie.slice(jobsAdminCookie.length + 1);
      await authenticationService.revoke(adminToken, config.AUTH_SECRET, "jobs", "participant");
      assert.equal((await authenticationService.validate(adminToken, config.AUTH_SECRET, "jobs"))?.userId, director.id);
      assert.equal((await internalForm(adminForms + "jobs-phone-signup", { method: "POST", headers: { origin }, body: new URLSearchParams() })).status, 404);
      const bothCookies = sessionCookie + "; " + adminCookie;
      for (const [path, operation] of [["/api/jobs/forms/", "publish"], ["/api/jobs/forms/", "review"], ["/api/jobs/admin/forms/", "submit"]]) {
        const crossWorkspace = await internalForm(origin + path + "training/advisor-lesson", {
          method: "POST", headers: { origin, cookie: bothCookies }, body: new URLSearchParams({ operation, jobKey: "JOB-001" }),
        });
        assert.equal(crossWorkspace.status, 200);
        assert.equal((await crossWorkspace.json()).state.error, "Open this action from your training dashboard.");
      }
      for (const workspace of ["admin", "participant"]) {
        await requests.run(createContext(new Headers({ cookie: bothCookies, [jobsWorkspaceHeader]: workspace })), async () => {
          const portal = siteById("jobs")!;
          assert.equal((await getWorkspacePortalSession(portal))?.userId, workspace === "admin" ? director.id : applicant.userId);
          assert.equal((await getPortalSession(portal))?.userId, workspace === "admin" ? undefined : applicant.userId);
        });
      }
      const wrongLogin = await internalForm(adminForms + "jobs-phone-login", { method: "POST", redirect: "manual", headers: { origin, cookie: bothCookies }, body: loginBody });
      assert.match((await wrongLogin.json()).state.error, /administrator account/);
      assert.equal(wrongLogin.headers.getSetCookie().length, 0);
      const adminLogout = await internalForm(adminForms + "portal-logout", { method: "POST", redirect: "manual",
        headers: { origin, cookie: bothCookies }, body: new URLSearchParams({ site: "jobs" }) });
      assert.equal(adminLogout.headers.get("location"), "/sites/jobs/admin");
      assert.ok(adminLogout.headers.getSetCookie().every(value => value.startsWith(jobsAdminCookie + "=;")));
      assert.equal(await authenticationService.validate(adminCookie.slice(jobsAdminCookie.length + 1), config.AUTH_SECRET, "jobs"), null);
      assert.equal((await authenticationService.validate(token, config.AUTH_SECRET, "jobs"))?.userId, applicant.userId);
      const secondAdmin = (await adminLogin()).headers.getSetCookie()[0].split(";")[0];
      // Only verified introduction playback unlocks local signup.
      Object.assign(process.env, { NODE_ENV: "development", NICEJOBS_DEV_SKIP_EMAIL_OTP: "true", NICEJOBS_EMAIL_AUTH_ENABLED: "false" });
      const localContact = { country: "US", nationalNumber: "2025550178" };
      const localEmail = "local-signup@example.invalid";
      const signup = (overrides: Record<string, string> = {}, accept = "*/*") => internalForm(forms + "jobs-phone-signup", {
        method: "POST", redirect: "manual", headers: { origin, accept, cookie: introductionCookie },
        body: new URLSearchParams({ ...localContact, displayName: "Local applicant", email: localEmail, pin, confirmPin: pin, acknowledge: "on", acceptLegal: "on", ...overrides })
      });
      const created = await signup({}, "application/json");
      assert.equal(created.status, 200);
      assert.equal((await created.json()).destination, "/sites/jobs/signup/about-you");
      const welcomeCookie = created.headers.getSetCookie().find(value => value.startsWith("nice_jobs_session="));
      assert.ok(welcomeCookie && /HttpOnly/i.test(welcomeCookie));
      const localUser = await prisma.user.findUniqueOrThrow({ where: { email: localEmail } });
      const welcomeToken = welcomeCookie.split(";")[0].slice("nice_jobs_session=".length);
      assert.equal((await authenticationService.validate(welcomeToken, config.AUTH_SECRET, "jobs"))?.userId, localUser.id);
      assert.equal(localUser.emailVerifiedAt, null);
      assert.equal(await prisma.emailAuthChallenge.count({ where: { userId: localUser.id } }), 0);
      const { checkParticipantPayoutDetails } = await import("./test-participant-payout-details");
      await checkParticipantPayoutDetails(prisma, applicant.userId, localUser.id, director.id, pin, (fields, signedIn) =>
        internalForm(origin + "/api/jobs/forms/dashboard/participant-payout-details", {
          method: "POST", headers: { origin, accept: "application/json", ...(signedIn && { cookie: sessionCookie }) },
          body: new URLSearchParams(fields),
        }));
      // Earlier workspace sign-ins share this fixture. Give its duplicate-signup check a fresh PIN window.
      await prisma.securityRateBucket.deleteMany({ where: { key: securityKey("nicejobs:pin:account:minute", account.jobsPhone!) } });
      for (const details of [
        { nationalNumber: "2025550182", email: localEmail, pin },
        { nationalNumber: localContact.nationalNumber, email: "another-applicant@example.invalid", pin },
        { nationalNumber: contact.nationalNumber, email: "fixture@example.invalid", pin: "572390" }
      ]) {
        const duplicate = await signup({ ...details, confirmPin: details.pin });
        assert.equal(duplicate.status, 200);
        const duplicateState = (await duplicate.json()).state;
        assert.equal(duplicateState.contactConflict, true, duplicateState.error);
        assert.ok(!duplicate.headers.getSetCookie().some(value => value.startsWith("nice_jobs_session=")));
      }
      // More attempts than the ordinary phone and PIN quotas must still reach validation in test mode.
      for (let attempt = 0; attempt < 5; attempt++) {
        const conflict = await signup({ email: "different-applicant@example.invalid" });
        assert.equal((await conflict.json()).state.contactConflict, true);
        const invalidPin = await authenticationService.loginJobsPin({ ...localContact, pin: "572390" }, secret);
        assert.equal(invalidPin, null);
      }
      const retry = await signup({ email: localEmail.toUpperCase(), nationalNumber: "(202) 555-0178" });
      assert.equal(retry.status, 303);
      assert.equal(retry.headers.get("location"), "/sites/jobs/gateway");
      const retryCookie = retry.headers.getSetCookie().find(value => value.startsWith("nice_jobs_session="));
      assert.ok(retryCookie);
      const retryToken = retryCookie.split(";")[0].slice("nice_jobs_session=".length);
      assert.equal((await authenticationService.validate(retryToken, config.AUTH_SECRET, "jobs"))?.userId, localUser.id);
      assert.equal(await prisma.user.count({ where: { email: localEmail } }), 1);
      assert.equal(await prisma.membership.count({ where: { personId: localUser.personId! } }), 1);
      const { participantManagement } = await import("@server/services/nicejobs/participant-management");
      const incompleteSearch = { divisionId: career.id, setup: "incomplete", search: "Local applicant" };
      assert.deepEqual((await participantManagement.list(director.id, incompleteSearch)).records.map(row => row.id), [localUser.id]);
      const countBeforeProfile = await participantManagement.incompleteProfileCount(director.id, { divisionId: career.id });
      assert.ok(countBeforeProfile !== null && countBeforeProfile > 0);
      const introResult = await internalForm(forms + "acknowledge-introduction", {
        method: "POST", redirect: "manual", headers: { origin, cookie: welcomeCookie.split(";")[0] },
        body: new URLSearchParams()
      });
      assert.match((await introResult.json()).state.error, /introduction session is unavailable/);
      const profileResult = await internalForm(origin + "/api/jobs/forms/about-you/save-about-you", {
        method: "POST", redirect: "manual", headers: { origin, cookie: welcomeCookie.split(";")[0] },
        body: new URLSearchParams({
          mode: "REGISTRATION", revision: "0", aboutYou: "STUDENT", age: "22", education: "College",
          location: "Test city", minutes: "30", experience: "", consent: "accepted"
        })
      });
      assert.equal(profileResult.status, 303);
      assert.equal(profileResult.headers.get("location"), "/sites/jobs/signup/complete");
      const { candidateAboutYou } = await import("@server/services/nicejobs/candidate-about-you");
      assert.equal(await candidateAboutYou.read(localUser.id), "STUDENT");
      assert.deepEqual((await participantManagement.list(director.id, incompleteSearch)).records, []);
      assert.equal(await participantManagement.incompleteProfileCount(director.id, { divisionId: career.id }), countBeforeProfile - 1);
      assert.equal((await participantManagement.detail(director.id, localUser.id)).profileComplete, true);
      const ownRow = await prisma.niceJobsRegistration.findUniqueOrThrow({ where: { userId: localUser.id }, include: { documents: true } });
      const command = async (fields: Record<string, string>, admin = false) => {
        const endpoint = admin ? "/api/jobs/admin/forms/registration/update" : "/api/jobs/forms/registration/update";
        return (await internalForm(origin + endpoint, { method: "POST", headers: { origin, accept: "application/json", cookie: admin ? secondAdmin : welcomeCookie.split(";")[0] }, body: new URLSearchParams(fields) })).json();
      };
      let revision = ownRow.revision;
      for (const doc of ownRow.documents) {
        assert.equal((await command({ action: "review", revision: String(revision++), key: doc.key, version: doc.version })).destination, "/sites/jobs/signup/complete");
      }
      const accept = { action: "accept", revision: String(revision), ...Object.fromEntries(ownRow.documents.map(d => [d.key, d.version])) };
      assert.equal((await command(accept)).destination, "/sites/jobs/signup/complete");
      const rejection = { action: "decide", candidate: localUser.id, decision: "REJECTED", remarks: "Test decision", revision: String(++revision) };
      assert.match((await command(rejection, true)).state.error, /no longer awaiting review/);
      // Existing applications that were already in manual review keep their decision workflow.
      await prisma.niceJobsRegistration.update({ where: { userId: localUser.id }, data: { status: "PENDING" } });
      assert.equal((await command(rejection, true)).state.message, "Decision recorded.");
      assert.equal(await prisma.niceJobsRegistration.count({ where: { userId: localUser.id, status: "REJECTED", emailNextAttemptAt: null } }), 1);
      const { checkRegistrationApi } = await import("./test-registration-workflow");
      await checkRegistrationApi(prisma, origin, secondAdmin);
      process.env.NICEJOBS_DEV_SKIP_EMAIL_OTP = "false";
      assert.equal(await authenticationService.validate(retryToken, config.AUTH_SECRET, "jobs"), null);
      assert.equal(await authenticationService.loginJobsPin({ ...localContact, pin }, secret), null);
      const signedOut = await internalForm(forms + "portal-logout", {
        method: "POST", headers: { origin, cookie: sessionCookie + "; " + secondAdmin },
        body: new URLSearchParams({ site: "jobs" }), redirect: "manual"
      });
      assert.equal(signedOut.status, 303);
      assert.equal(signedOut.headers.get("location"), "/sites/jobs/login");
      assert.ok(signedOut.headers.getSetCookie().some(value => value.startsWith("nice_jobs_session=;")));
      assert.equal(await authenticationService.validate(token, config.AUTH_SECRET, "jobs"), null);
      assert.equal((await authenticationService.validate(secondAdmin.slice(jobsAdminCookie.length + 1), config.AUTH_SECRET, "jobs"))?.userId, director.id);
      console.log("Verified independent admin and participant sign-in, dashboard identities and sign-out in one cookie jar.");
    } finally {
      await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    }
    const { checkParticipantFinance } = await import("./test-participant-finance");
    const { financeService } = await import("@server/services/nicejobs/finance");
    const walletRead = await prisma.permission.findUniqueOrThrow({ where: { key: "nicejobs.finance.wallet.read" } });
    const liabilitiesQuery = { management: true, divisionId: career.id, incentiveLiabilities: "1" };
    await assert.rejects(financeService.list(director.id, liabilitiesQuery), /not authorized|unavailable/i);
    await prisma.rolePermission.create({ data: { roleId: role.id, permissionId: walletRead.id } });
    const walletReaderOutcomes = await readOutcomes();
    assert.equal(walletReaderOutcomes.financeAttention?.adjustments, null);
    assert.deepEqual(walletReaderOutcomes.incentiveLiabilities, []);
    assert.deepEqual((await financeService.list(director.id, liabilitiesQuery)).records, []);
    await assert.rejects(financeService.list(director.id, { ...liabilitiesQuery, divisionId: otherDivision.id }), /not authorized|unavailable/i);
    const pendingAdjustments = { management: true, divisionId: career.id, financeAttention: "pending" };
    await assert.rejects(financeService.records(director.id, "adjustments", pendingAdjustments), /not authorized|unavailable/i);
    const financePermissions = await prisma.permission.findMany({ where: { key: { in: [
      "nicejobs.finance.incentive.read", "nicejobs.finance.wallet.adjust", "nicejobs.finance.settlement.read",
    ] } } });
    await prisma.rolePermission.createMany({ data: financePermissions.map(p => ({ roleId: role.id, permissionId: p.id })) });
    await assert.rejects(financeService.records(director.id, "payouts", {
      management: true, divisionId: otherDivision.id, financeAttention: "pending",
    }), /not authorized|unavailable/i);
    const financeFixture = await checkParticipantFinance(prisma, career.parentId!, career.id, product.id, director.id);
    const advisorAssignment = await financeFixture.activateVersion(version.id);
    const { seedParticipantEnquiries } = await import("./fixtures/participant-enquiries");
    const { leadService } = await import("@server/services/nicejobs/leads");
    await prisma.$transaction(db => seedParticipantEnquiries(db, career.parentId!, career.id,
      { id: director.id, personId: director.personId! }, advisorAssignment.id, financeFixture.mentorAssignment.id));
    const allLeads = await leadService.list(director.id, { divisionId: career.id });
    assert.equal(allLeads.records.length, 4);
    const enquiry = allLeads.records.find(lead => lead.name === "Anita Joshi (Demo)")!;
    // Exercise the detail form commands against a disposable lead with an active assignment.
    const manageLeads = await prisma.permission.findUniqueOrThrow({ where: { key: "nicejobs.lead.manage" } });
    const leadGrant = { roleId:role.id, permissionId:manageLeads.id };
    await prisma.rolePermission.create({ data:leadGrant });
    const readLead = () => leadService.detail(director.id, enquiry.id);
    const current = await readLead();
    assert.equal(current.canPerform, true);
    await assert.rejects(leadService.detail(director.id, enquiry.id, undefined, undefined, undefined, true), /unavailable/i);
    const followup = { scheduledAt:new Date(Date.now()+86_400_000).toISOString(), type:"CALL", purpose:"Review intake" };
    const recordContact = { operation:"CONTACT", leadId:enquiry.id, revision:current.lead.revision, confirmed:true,
      idempotencyKey:randomUUID(), type:"CALL", outcome:"Requested information", nextAction:"Review intake", nextFollowup:followup };
    await leadService.mutate(director.id, recordContact);
    await leadService.mutate(director.id, recordContact);
    const contacted = await readLead();
    assert.equal(contacted.nextAction, "Review intake");
    assert.equal(contacted.followups.length, 1);
    assert.equal(contacted.activity.filter(a => a.kind === "CONTACT").length, 1);
    const scheduled = contacted.followups[0];
    const complete = { operation:"COMPLETE", confirmed:true, idempotencyKey:randomUUID(), leadId:enquiry.id,
      revision:contacted.lead.revision, followupId:scheduled.id, followupRevision:scheduled.revision,
      outcome:"Intake reviewed", nextAction:"Confirm decision", nextFollowup:{ ...followup, purpose:"Confirm decision" } };
    await assert.rejects(leadService.mutate(director.id, { ...complete, revision:current.lead.revision }), /changed/i);
    await leadService.mutate(director.id, complete);
    const completed = await readLead();
    assert.equal(completed.followups.find(f=>f.id===scheduled.id)?.status, "COMPLETED");
    const remaining = completed.followups.find(f=>f.status==="SCHEDULED")!;
    await leadService.mutate(director.id, { operation:"CANCEL", confirmed:true, idempotencyKey:randomUUID(), leadId:enquiry.id,
      revision:completed.lead.revision, followupId:remaining.id, followupRevision:remaining.revision, reason:"Requested by learner" });
    const cancelled = await readLead();
    assert.equal(cancelled.nextFollowup, null);
    assert.equal(cancelled.followups.find(f=>f.id===remaining.id)?.status, "CANCELLED");
    await prisma.rolePermission.deleteMany({ where:leadGrant });
    assert.equal((await readLead()).canPerform, false);
    console.log("Verified scoped lead detail, contact replay, follow-up completion and cancellation, stale revisions and read-only access.");
    // Move ownership to Nidus. The CREATE activity must still credit the original AIRA assignment.
    await prisma.niceJobsLead.update({ where: { id: enquiry.id }, data: { currentWorkerAssignmentId: financeFixture.mentorAssignment.id } });
    const earlyQueue = await leadService.list(director.id, { divisionId: career.id, enquiriesAt: "2000-01-01T00:00:00Z" });
    assert.equal(earlyQueue.records.length, 0);
    // Distribute the fixture verifications across UTC boundaries after testing the current month's earnings.
    const verifiedTimes = ["2024-02-28T23:59:59.999Z", "2024-02-29T00:00:00.000Z", "2024-03-02T23:59:59.999Z", "2024-02-29T12:00:00.000Z"];
    for (const [index, verifiedAt] of verifiedTimes.entries()) {
      await prisma.niceJobsAdmission.update({
        where: { companyId_externalAdmissionId: { companyId: career.parentId!, externalAdmissionId: "test-admission-" + index } },
        data: { verifiedAt: new Date(verifiedAt) },
      });
    }
    const dates = { from: "2024-02-29", to: "2024-03-02" };
    const outcomesAfterRefund = await readOutcomes(dates);
    assert.equal(outcomesAfterRefund.onboardingCompletions, 3);
    assert.equal(outcomesAfterRefund.enquiriesGenerated, 3);
    assert.deepEqual(outcomesAfterRefund.approvedPayouts?.map(row => [row.currency, row._count._all, row._sum.amountMinor]), [["INR", 1, 2400000n]]);
    assert.deepEqual(outcomesAfterRefund.financeAttention, { incentives: 0, adjustments: 0, settlements: 0, payouts: 1, exceptions: 0 });
    assert.deepEqual(outcomesAfterRefund.incentiveLiabilities, [{ currency: "INR", amountMinor: "2400000" }]);
    const { onboardingService } = await import("@server/services/nicejobs/onboarding");
    const readyPage = await onboardingService.list(director.id, false, { status: "READY", divisionId: career.id });
    assert.equal(readyPage.records.length, 3);
    const readyMentors = await onboardingService.list(director.id, false, { status: "READY", roleCode: "JOB-DCM", search: "fixture-earner" });
    assert.equal(readyMentors.records.length, 1);
    assert.equal((await onboardingService.list(director.id, false, { divisionId: otherDivision.id })).records.length, 0);
    assert.equal((await onboardingService.list(director.id, false, {}, true)).records.length, 0);
    assert.equal(outcomesAfterRefund.activeParticipants, 1, "One person holds all three qualifying assignments");
    assert.equal(outcomesAfterRefund.eligible, 3);
    assert.equal(outcomesAfterRefund.pending, 1);
    assert.equal(outcomesAfterRefund.admissionTrend?.selectedCount, 2);
    assert.deepEqual(outcomesAfterRefund.admissionTrend.buckets.map(b => b.count), [1, 0, 1]);
    const fullPeriod = await readOutcomes({ from: "2024-01-01", to: dates.to });
    assert.equal(fullPeriod.activeParticipants, outcomesAfterRefund.activeParticipants);
    assert.deepEqual(fullPeriod.comparison, outcomesAfterRefund.comparison);
    assert.equal(fullPeriod.admissionTrend?.interval, "Weekly");
    assert.equal(fullPeriod.admissionTrend.selectedCount, fullPeriod.eligible);
    assert.equal(fullPeriod.admissionTrend.buckets.reduce((sum, bucket) => sum + bucket.count, 0), fullPeriod.eligible);
    for (const [opportunity, jobId, assignments, pending, eligible] of [
      ["JOB-001", template.id, 2, 1, 3],
      ["JOB-DCM", financeFixture.mentorTemplateId, 1, 0, 0],
    ] as const) {
      const dashboard = await workforceCommandCenter.executiveOverview(director.id, { divisionId: career.id }, { ...dates, opportunity });
      assert.equal(dashboard.opportunity, opportunity);
      const enquiryQueue = await leadService.list(director.id, { divisionId: career.id, enquiriesAt: dashboard.asOf.toISOString(), opportunity });
      assert.deepEqual(enquiryQueue.records.map(row => row.name).sort(), opportunity === "JOB-001"
        ? ["Anita Joshi (Demo)", "Lina Mathew (Demo)"] : ["Vikram Bose (Demo)"]);
      assert.equal(dashboard.outcomes.enquiriesGenerated, enquiryQueue.records.length);
      const payoutQueue = await financeService.records(director.id, "payouts", {
        management: true, divisionId: career.id, opportunity, approvedPayoutsAt: dashboard.asOf.toISOString(),
      });
      const approved = opportunity === "JOB-001";
      assert.deepEqual(payoutQueue.records.map(row => [row.currency, row.amountMinor, row.status]),
        approved ? [["INR", "2400000", "PROVIDER_NOT_CONFIGURED"]] : []);
      assert.deepEqual(dashboard.outcomes.approvedPayouts?.map(row => Number(row._count._all)), approved ? [1] : []);
      const pendingPayouts = await financeService.records(director.id, "payouts", {
        management: true, divisionId: career.id, opportunity, financeAttention: "pending",
      });
      assert.deepEqual(pendingPayouts.records.map(row => row.id), approved ? [financeFixture.payoutId] : []);
      assert.equal(dashboard.outcomes.financeAttention?.payouts, pendingPayouts.records.length);
      assert.deepEqual(dashboard.outcomes.incentiveLiabilities, [{ currency: "INR", amountMinor: approved ? "2400000" : "0" }]);
      assert.equal(dashboard.outcomes.onboardingCompletions, opportunity === "JOB-001" ? 2 : 1);
      assert.equal(dashboard.outcomes.pending, pending);
      assert.equal(dashboard.outcomes.eligible, eligible);
      const trend = dashboard.outcomes.admissionTrend;
      assert.ok(trend);
      assert.equal(trend.selectedCount, opportunity === "JOB-001" ? 2 : 0);
      assert.deepEqual(trend.buckets.map(bucket => bucket.count), opportunity === "JOB-001" ? [1, 0, 1] : [0, 0, 0]);
      assert.deepEqual(dashboard.outcomes.registration, outcomesAfterRefund.registration);
      const metric = dashboard.metrics.find(row => row.key === "workers");
      assert.equal(metric?.value, assignments);
      assert.deepEqual(dashboard.outcomes.comparison, outcomesAfterRefund.comparison);
      const partner = dashboard.outcomes.comparison.find(row => row.code === opportunity);
      assert.ok(partner);
      assert.equal(partner.activePeople, 1, "One person holds two active AIRA versions and one active Nidus version");
      assert.equal(dashboard.outcomes.activeParticipants, partner.activePeople);
      assert.deepEqual([partner.assignments, partner.pending, partner.eligible], [metric.value, dashboard.outcomes.pending, dashboard.outcomes.eligible]);
      assert.ok(metric.href);
      const destination = new URL(metric.href, "http://localhost");
      assert.equal(destination.searchParams.get("jobId"), jobId);
      assert.equal(destination.searchParams.get("divisionId"), career.id);
      const directory = await employeeService.workforce(director.id, { divisionId: career.id, jobId });
      assert.equal(directory.records.length, assignments);
    }
    await financeFixture.checkReceiptAndReconciliation();
    const { checkAdminReports } = await import("./test-admin-reports");
    await checkAdminReports(prisma, director.id, role.id, career.id, career.parentId!, brand.id, financeFixture.payoutId);
    const { checkEnquiryFunnel } = await import("./test-enquiry-funnel");
    await checkEnquiryFunnel(prisma, director.id, career.parentId!, career.id, advisorAssignment.id);
    const { checkMonthlyActivityPlans } = await import("./test-monthly-activity-plans");
    await checkMonthlyActivityPlans(prisma, director.id, role.id, career.id, career.parentId!, brand.id, advisorAssignment.id);
    const { checkAdminHistory } = await import("./test-admin-history");
    await checkAdminHistory(prisma, director.id, career.parentId!, career.id, otherDivision.id);
    console.log("Verified both partners, assignment drill-down, UTC verification buckets, refunds, date-range and all-date admission totals, and independent registration totals.");
    const workers = await employeeService.workforce(director.id, { divisionId: career.id });
    const worker = workers.records.find(w => w.readinessBacked && w.status === "ACTIVE");
    assert.ok(worker);
    const detail = await employeeService.detail(director.id, worker.id);
    assert.equal(detail.assignment.name, worker.name);
    const { goalService } = await import("@server/services/nicejobs/goals");
    assert.equal((await goalService.list(director.id, worker.id)).assignmentId, worker.id);
    const otherJob = await prisma.niceJobsTemplate.create({ data: {
      companyId: career.parentId!, productId: product.id, code: "QA-OTHER",
      versions: { create: { number: 1, title: "Another opportunity", areas: { create: { divisionId: career.id } } } },
    }, select: { versions: { select: { id: true } } } });
    const activatedApplicant = await financeFixture.activateVersion(otherJob.versions[0].id, { personId: account.personId!, userId: account.id });
    const { checkActivatedWorkspaceAccess } = await import("./test-activated-workspace-access");
    await checkActivatedWorkspaceAccess(prisma, account.id, { userId: director.id, personId: person.id }, activatedApplicant.id);
    const { checkAdvisorTraining } = await import("./test-advisor-training");
    const workerRole = await prisma.role.findFirstOrThrow({ where: { organizationId: career.id, key: "qa-finance-self" } });
    const ownWorkspace = await prisma.permission.findUniqueOrThrow({ where: { key: "nicejobs.workspace.self" } });
    await prisma.rolePermission.createMany({ data: [{ roleId: workerRole.id, permissionId: ownWorkspace.id }], skipDuplicates: true });
    await checkAdvisorTraining(prisma, director.id, role.id, career.id, otherDivision.id, financeFixture.earnerPersonId, account.id);
    const withOtherJob = await readOutcomes(dates);
    assert.equal(withOtherJob.onboardingCompletions, 4);
    assert.equal(withOtherJob.activeParticipants, 2);
    assert.deepEqual(withOtherJob.comparison.map(partner => partner.activePeople), [1, 1]);
    const asOf = new Date();
    const currentRoles = createWorkforceCommandCenter(prisma, () => asOf);
    const roleCounts = async () => (await currentRoles.executiveOverview(director.id, { divisionId: career.id })).outcomes.comparison.map(p => p.activePeople);
    const mentor = financeFixture.mentorAssignment;
    const enrollment = { id: mentor.onboardingId! };
    await prisma.niceJobsOnboarding.update({ where: enrollment, data: { completedAt: new Date(asOf.getTime() + 1) } });
    assert.equal((await currentRoles.executiveOverview(director.id)).outcomes.onboardingCompletions, 3);
    await prisma.niceJobsOnboarding.update({ where: enrollment, data: { completedAt: asOf } });
    await prisma.niceJobsTrainingReview.update({ where: { id: mentor.readinessReviewId! }, data: { outcome: "NOT_READY" } });
    assert.equal((await currentRoles.executiveOverview(director.id)).outcomes.onboardingCompletions, 3);
    await prisma.niceJobsTrainingReview.update({ where: { id: mentor.readinessReviewId! }, data: { outcome: "READY" } });
    assert.equal((await currentRoles.executiveOverview(director.id)).outcomes.onboardingCompletions, 4);
    const assignmentWhere = { id: mentor.id };
    await prisma.niceJobsAssignment.update({ where: assignmentWhere, data: { endDate: asOf } });
    assert.deepEqual(await roleCounts(), [1, 0]);
    await prisma.niceJobsAssignment.update({ where: assignmentWhere, data: { endDate: new Date(asOf.getTime() + 1), startDate: asOf, activatedAt: asOf } });
    assert.deepEqual(await roleCounts(), [1, 1]);
    await prisma.niceJobsAssignment.update({ where: assignmentWhere, data: { startDate: new Date(asOf.getTime() + 1) } });
    assert.deepEqual(await roleCounts(), [1, 0]);
    await prisma.niceJobsAssignment.update({ where: assignmentWhere, data: { startDate: asOf, activatedAt: null } });
    assert.deepEqual(await roleCounts(), [1, 0]);
    await prisma.niceJobsAssignment.update({ where: assignmentWhere, data: { activatedAt: asOf, readinessReviewId: null } });
    assert.deepEqual(await roleCounts(), [1, 0]);
    await prisma.niceJobsAssignment.update({ where: assignmentWhere, data: { readinessReviewId: mentor.readinessReviewId } });
    await prisma.membership.updateMany({ where: { organizationId: career.id, personId: financeFixture.earnerPersonId }, data: { endDate: asOf } });
    assert.deepEqual(await roleCounts(), [0, 0]);
    assert.equal((await readOutcomes()).activeParticipants, 1, "The second person remains active only on the other template");
    console.log("Verified active role counts across duplicate versions, both roles, date boundaries, activation, readiness and expired membership.");
    const { checkParticipantManagement } = await import("./test-participant-management");
    await checkParticipantManagement(prisma, director.id, role.id, career.id, otherDivision.id);
    const { checkStaffManagement } = await import("./test-staff-management");
    await checkStaffManagement(prisma, director.id, role.id, career.id, career.parentId!, brand.id);
    const { checkCompanyRegistryEdits } = await import("./test-company-registry");
    await checkCompanyRegistryEdits(prisma, director.id, career.parentId!, career.id, otherDivision.id, brand.id);
    const { checkAdminInvitation } = await import("./test-admin-invitation");
    await checkAdminInvitation(prisma, career.id, otherDivision.id, secret);
    await prisma.hrAssignment.update({ where: { id: assignment.id }, data: { endDate: new Date(0) } });
    await assert.rejects(requirePortalAccess(prisma, director.id, "jobs"));
    await assert.rejects(employeeService.workforce(director.id), /Workforce scope unavailable/);
    await checkRateWindows(prisma);
    const one = await prisma.person.create({ data: { displayName: "Optional uniqueness A", email: null } });
    const two = await prisma.person.create({ data: { displayName: "Optional uniqueness B" } });
    assert.equal(await prisma.person.count({ where: { email: null, id: { in: [one.id, two.id] } } }), 2);
    await assert.rejects(prisma.$transaction(async db => {
      await db.person.create({ data: { id: "rollback", displayName: "Rollback" } });
      throw new Error("Test rollback");
    }), /Test rollback/);
    assert.equal(await prisma.person.count({ where: { id: "rollback" } }), 0);
    const { niceJobsService: jobs } = await import("@server/services/nicejobs/service");
    const author = await prisma.user.create({ data: { email: "area-editor@example.invalid", person: { create: { displayName: "Area editor" } } } });
    async function assignAreaRole(organizationId: string, keys: string[]) {
      const areaRole = await prisma.role.create({ data: { organizationId, key: "test-area-editor", name: "Test area editor",
        permissions: { create: keys.map(key => ({ permission: { connect: { key } } })) } } });
      await prisma.membership.create({ data: { personId: author.personId!, organizationId, roles: { create: { roleId: areaRole.id } } } });
    }
    await assignAreaRole(career.parentId!, ["nicejobs.job.create", "nicejobs.job.read"]);
    await assert.rejects(jobs.addBusinessArea(author.id, "Design"), /unavailable/i);
    await assignAreaRole(career.id, ["nicejobs.job.create", "nicejobs.job.read", "company.manage", "nicejobs.staff.access.manage"]);
    assert.equal((await jobs.options(author.id)).canAddBusinessArea, true);
    await assert.rejects(jobs.addBusinessArea(author.id, otherDivision.name), /denied/i);
    const [firstArea, repeatArea] = await Promise.all([
      jobs.addBusinessArea(author.id, "Design Studio"), jobs.addBusinessArea(author.id, " design  studio "),
    ]);
    assert.equal(firstArea.id, repeatArea.id);
    assert.ok((await jobs.options(author.id)).createIds.includes(firstArea.id));
    assert.equal(await prisma.operationalEvent.count({ where: { entityId: firstArea.id, eventType: "nicejobs.business_area.created" } }), 1);
    const areaDraft = await jobs.create(author.id, { code: "AREA-TEST", title: "Project designer", divisionIds: [firstArea.id] });
    assert.equal(await prisma.niceJobsVersionArea.count({ where: { versionId: areaDraft.id, divisionId: firstArea.id } }), 1);
    const linkEmail = "link-verification@example.invalid";
    const linkApplicant = await applicantAccess.register({ country: "US", nationalNumber: "2025550198", displayName: "Link Applicant", email: linkEmail, acknowledge: true });
    await email.beginRegistration(linkApplicant.userId);
    const token = new URLSearchParams(new URL(verificationLink).hash.slice(1)).get("verify");
    assert.equal((await email.completeRegistration({ token }, secret)).session.userId, linkApplicant.userId);
    await assert.rejects(email.completeRegistration({ token }, secret));
    await assert.rejects(email.completeRegistration({ email: linkEmail, code }, secret));
    const { checkPerformanceRecords } = await import("./test-performance-records");
    await checkPerformanceRecords(prisma, career.parentId!, career.id, version.id);
    const { checkKnowledgeReceipts } = await import("./test-knowledge-receipts");
    await checkKnowledgeReceipts(prisma, career.parentId!, career.id, version.id);
    console.log("PostgreSQL registration, single-use email links and codes, PIN, Express sign-in and logout, session, dashboard, catalogue, concurrent rate limiting, optional fields and rollback passed.");
  } finally {
    // Only the fresh random database created above is eligible for cleanup.
    await prisma.$disconnect();
    await admin.query('DROP DATABASE "' + database + '" WITH (FORCE)');
    await admin.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
