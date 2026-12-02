import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createMonthlyActivityPlans } from "../services/nicejobs/monthly-activity-plans";
import { createEmployeeService } from "../services/nicejobs/employee";
import { followingCalendarMonth } from "../services/nicejobs/monthly-target-history";

export async function checkMonthlyActivityPlans(db: PrismaClient, directorId: string, roleId: string, divisionId: string, companyId: string, brandId: string, assignmentId: string) {
  const month = followingCalendarMonth(new Date().toISOString().slice(0,7));
  const next = followingCalendarMonth(month), last = new Date(new Date(next + "-01").getTime() - 86400000);
  let clock = new Date(last.getTime() - 86400000);
  const service = createMonthlyActivityPlans(db, () => clock);
  const common = { assignmentId, month, confirmed: true };
  async function grant(role: string, keys: string[]) {
    for (const p of await db.permission.findMany({ where: { key: { in: keys } } })) await db.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role, permissionId: p.id } }, create: { roleId: role, permissionId: p.id }, update: {},
    });
  }
  const worker = await db.niceJobsAssignment.findUniqueOrThrow({ where: { id: assignmentId }, include: { profile: true } });
  const own = await db.user.findFirstOrThrow({ where: { personId: worker.profile.personId } });
  const ownRole = await db.role.findFirstOrThrow({ where: { key: "qa-finance-self", organizationId: divisionId } });
  await grant(ownRole.id, ["organization.read", "nicejobs.workspace.self", "nicejobs.work.read", "nicejobs.work.perform", "nicejobs.report.self", "nicejobs.blocker.self"]);
  await assert.rejects(service.overview(directorId, assignmentId, month));
  await grant(roleId, ["nicejobs.work.manage", "task.read", "task.manage", "nicejobs.report.read"]);
  const secondPerson = await db.person.create({ data: { displayName: "Monthly planning second reviewer",
    metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE" }) } });
  const second = await db.user.create({ data: { personId: secondPerson.id, email: "planning-reviewer@example.invalid", emailVerifiedAt: new Date(), jobsPhoneVerifiedAt: new Date() } });
  await db.employment.create({ data: { personId: secondPerson.id, companyId, status: "ACTIVE", assignments: { create: { brandId, status: "ACTIVE", startDate: new Date(), designation: "Director" } } } });
  await db.membership.create({ data: { personId: secondPerson.id, organizationId: divisionId, scopeKey: "hr-nicejobs-director", roles: { create: { roleId } } } });
  const template = { ...common, operation: "TEMPLATE", title: "Monthly activity fixture", description: "Record the day's work",
    frequency: "DAILY", weekday: null, evidenceRequired: false };
  await assert.rejects(service.mutate(own.id, template));
  const daily = await service.mutate(directorId, template);
  const weekly = await service.mutate(second.id, { ...template, title: "Weekly activity fixture", frequency: "WEEKLY", weekday: last.getUTCDay() });
  const selected = [daily.id, weekly.id];
  const preview = await service.overview(directorId, assignmentId, month, selected);
  assert.equal(preview.schedule.length, 3);
  assert.ok(preview.schedule.every(row => row.task === null));
  const generate = { ...common, operation: "GENERATE", templateIds: selected, preview: preview.preview };
  await service.mutate(directorId, { ...template, templateId: daily.id, revision: 0, description: "Updated task detail" });
  await assert.rejects(service.mutate(directorId, generate), /Review the current schedule/);
  generate.preview = (await service.overview(directorId, assignmentId, month, selected)).preview;
  const [first, secondRun] = await Promise.all([service.mutate(directorId, generate), service.mutate(second.id, generate)]);
  assert.equal(first.id, secondRun.id);
  await service.mutate(second.id, generate);
  assert.equal(await db.niceJobsMonthlyActivityTask.count({ where: { planId: first.id } }), 3);
  const employee = createEmployeeService(db, () => clock);
  const work = await employee.work(own.id, { workspaceId: assignmentId, search: "activity fixture" });
  assert.equal(work.records.length, 3);
  assert.ok(work.records.every(task => task.dueDate && task.dueDate.toISOString().slice(0, 7) === month));
  assert.equal(preview.timezone, "Asia/Kolkata");
  const today = await employee.work(own.id, { workspaceId: assignmentId, search: "activity fixture", view: "today" });
  assert.equal(today.records.length, 1);
  const report = await employee.mutate(own.id, { idempotencyKey: randomUUID(), confirmed: true, operation: "DAILY_REPORT",
    workspaceId: assignmentId, reportDate: clock.toISOString().slice(0, 10) });
  const stored = await db.niceJobsDailyReport.findUniqueOrThrow({ where: { id: report.id } });
  const snapshot = JSON.parse(stored.taskSnapshot) as { id: string }[];
  assert.deepEqual(snapshot.filter(row => work.records.some(task => task.id === row.id)).map(row => row.id), [today.records[0].id]);
  await assert.rejects(service.mutate(directorId, { ...common, operation: "CLOSE", reason: "Month reviewed" }), /month must end/);
  await assert.rejects(service.mutate(second.id, { ...common, operation: "ROLLOVER" }), /Close the previous/);
  clock = new Date(next + "-01T01:00:00Z");
  await service.mutate(directorId, { ...common, operation: "CLOSE", reason: "Reviewed monthly activity and daily reports." });
  assert.equal((await service.overview(second.id, assignmentId, month)).status, "CLOSED");
  const rolled = await service.mutate(directorId, { ...common, operation: "ROLLOVER" });
  assert.equal((await service.mutate(second.id, { ...common, operation: "ROLLOVER" })).id, rolled.id);
  const pending = await service.overview(directorId, assignmentId, next);
  assert.equal(pending.status, "OPEN");
  assert.equal(pending.items.length, 2);
  assert.ok(pending.schedule.length >= 31 && pending.schedule.every(row => row.task === null));
  assert.equal((await employee.work(own.id, { workspaceId: assignmentId, search: "activity fixture" })).records.length, 3);
  const futureMonth = followingCalendarMonth(next);
  await db.niceJobsMonthlyActivityPlan.create({ data: { assignmentId, month: futureMonth, configuration: JSON.stringify({ items: [pending.items[0]], timezone: pending.timezone }), startDay: futureMonth + "-01" } });
  clock = new Date(futureMonth + "-01T01:00:00Z");
  await service.mutate(directorId, { ...common, month: next, operation: "CLOSE", reason: "Reviewed the next reporting period." });
  await assert.rejects(service.mutate(directorId, { ...common, month: next, operation: "ROLLOVER" }), /different activity plan/);
  console.log("Verified monthly previews, stale templates, concurrent schedules, participant tasks, independent month-end closure and rollover.");
}
