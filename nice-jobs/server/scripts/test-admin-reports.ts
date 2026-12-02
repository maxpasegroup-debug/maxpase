import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { createMentorControl } from "../services/nicejobs/mentor-control";
import { createWorkforceCommandCenter } from "../services/nicejobs/command-center";

export async function checkAdminReports(db: PrismaClient, directorId: string, roleId: string, divisionId: string, companyId: string, brandId: string, payoutId: string) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.protocol !== "postgresql:" || !["127.0.0.1", "localhost"].includes(url.hostname) ||
      !/^\/nicejobs_test_[a-f0-9]{32}$/.test(url.pathname)) throw new Error("Disposable local PostgreSQL required");

  const receipt = await db.niceJobsPaymentReceipt.findUniqueOrThrow({ where: { intentId: payoutId } });
  const day = receipt.verifiedAt.toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  const clock = new Date(tomorrow + "T12:00:00.000Z");
  const reports = createWorkforceCommandCenter(db, () => clock);
  const read = (userId: string, selected: string, opportunity: "JOB-001" | "JOB-DCM" = "JOB-001") =>
    reports.analyticsReport(userId, { divisionId }, { from: selected, to: selected, opportunity }, true);
  type Report = Awaited<ReturnType<typeof read>>;
  const amounts = (rows: Report["activity"]) => rows.filter(r => r.group === "Paid incentives" && r.measure === "Transfers verified in period").map(r => [r.unit, r.value]);
  const transferCount = (rows: Report["activity"]) => rows.find(r => r.group === "Paid incentives" && r.measure === "Verified transfers")?.value;
  const current = await read(directorId, day);
  assert.deepEqual(amounts(current.activity), [["INR", "24000.00"]]);
  assert.equal(transferCount(current.activity), 1);
  assert.deepEqual(amounts(current.priorActivity), []);
  assert.equal(transferCount(current.priorActivity), 0);
  const comparison = await read(directorId, tomorrow);
  assert.deepEqual(amounts(comparison.priorActivity), [["INR", "24000.00"]]);
  assert.deepEqual(amounts(comparison.activity), []);
  assert.equal(transferCount((await read(directorId, day, "JOB-DCM")).activity), 0);

  const command = await db.permission.findUniqueOrThrow({ where: { key: "nicejobs.command.read" } });
  const limitedRole = await db.role.create({ data: { key: "fixture-report-reader", name: "Report reader", organizationId: divisionId,
    permissions: { create: { permissionId: command.id } } } });
  const limitedPerson = await db.person.create({ data: { displayName: "Limited report reader", memberships: {
    create: { organizationId: divisionId, roles: { create: { roleId: limitedRole.id } } },
  } } });
  const limited = await db.user.create({ data: { email: "limited-report@example.invalid", personId: limitedPerson.id } });
  const restricted = await read(limited.id, day);
  assert.equal(transferCount(restricted.activity), undefined);
  assert.equal(transferCount(restricted.priorActivity), undefined);
  assert.equal(restricted.data.outcomes.analytics.liability, null);

  const permissions = await db.permission.findMany({ where: { key: { in: ["nicejobs.knowledge.review", "nicejobs.knowledge.publish"] } } });
  assert.equal(permissions.length, 2);
  for (const p of permissions) await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId, permissionId: p.id } },
    create: { roleId, permissionId: p.id }, update: {} });
  const second = await db.person.create({ data: { displayName: "Mentor reviewer", metadata: JSON.stringify({
    authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE",
  }) } });
  const reviewer = await db.user.create({ data: { email: "mentor-reviewer@example.invalid", personId: second.id, emailVerifiedAt: new Date(), jobsPhoneVerifiedAt: new Date() } });
  const employment = await db.employment.create({ data: { personId: second.id, companyId, status: "ACTIVE" } });
  await db.hrAssignment.create({ data: { employmentId: employment.id, brandId, designation: "Director", status: "ACTIVE", startDate: new Date() } });
  await db.membership.create({ data: { personId: second.id, organizationId: divisionId, scopeKey: "hr-nicejobs-director", roles: { create: { roleId } } } });
  const mentor = createMentorControl(db), topic = "communication";
  const initial = await mentor.read(directorId, topic, true);
  assert.ok(initial.staff);
  const guide = { ...initial.current.guide, title: "Prepare for an initial counselling call" };
  const saved = await mentor.save(directorId, { topic, operation: "SAVE", revision: initial.staff.state.revision, guide });
  const submitted = await mentor.save(directorId, { topic, operation: "SUBMIT", revision: saved });
  assert.equal((await mentor.read(reviewer.id, topic, false)).current.version, initial.current.version);
  await assert.rejects(mentor.save(directorId, { topic, operation: "PUBLISH", revision: submitted }), /independent reviewer/i);
  await mentor.save(reviewer.id, { topic, operation: "PUBLISH", revision: submitted });
  const published = await mentor.read(reviewer.id, topic, false);
  assert.deepEqual(published.current, { version: initial.current.version + 1, guide });
  assert.equal(await db.auditEvent.count({ where: { actorUserId: reviewer.id, organizationId: divisionId, entityType: "MentorPracticeScenario",
    entityId: topic, action: "nicejobs.mentor.publish", result: "SUCCESS" } }), 1);
  console.log("Verified period comparisons, receipt currency totals, report permissions and independently published mentor guidance.");
}
