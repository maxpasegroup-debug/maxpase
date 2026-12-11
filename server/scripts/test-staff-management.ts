import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { requirePortalAccess } from "../services/portals/policy";
import { createAccessContext } from "../services/authorization/engine";
import { staffAccessPermission, staffRoleMembership } from "../services/authorization/nicejobs-staff";
import { ensureNiceJobsStaffRoles } from "../services/nicejobs/staff-role-presets";
import { createStaffRoleManagement } from "../services/nicejobs/staff-role-management";

export async function checkStaffRolePresets(db: PrismaClient, divisionId: string) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(url.protocol === "postgresql:" && ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/nicejobs_test_[a-f0-9]{32}$/.test(url.pathname));
  const expected = {
    "nicejobs-reporting-reader": ["audit.read", "nicejobs.command.read", "nicejobs.performance.read", "nicejobs.report.read", "nicejobs.workspace.read", "person.read"],
    "nicejobs-support-operator": ["operations.process"], "nicejobs-training-reviewer": ["nicejobs.ojt.review", "nicejobs.onboarding.read"],
  };
  const read = () => db.role.findMany({ where: { organizationId: divisionId, key: { in: Object.keys(expected) } },
    select: { id: true, key: true, principalType: true, status: true, permissions: { select: { permission: { select: { key: true } } } } } });
  await db.$transaction(tx => ensureNiceJobsStaffRoles(tx, divisionId));
  const roles = await read();
  assert.deepEqual(Object.fromEntries(roles.map(r => [r.key, r.permissions.map(p => p.permission.key).sort()])), expected);
  assert(roles.every(r => r.principalType === "HUMAN" && r.status === "ACTIVE"));
  assert.equal(await db.membershipRole.count({ where: { roleId: { in: roles.map(r => r.id) } } }), 0);
  const role = roles.find(r => r.key === "nicejobs-training-reviewer")!;
  const permission = await db.permission.findUniqueOrThrow({ where: { key: "nicejobs.onboarding.read" } });
  await db.rolePermission.delete({ where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } } });
  await db.$transaction(tx => ensureNiceJobsStaffRoles(tx, divisionId));
  assert.deepEqual((await read()).find(r => r.id === role.id)?.permissions.map(p => p.permission.key), ["nicejobs.ojt.review"]);
  await assert.rejects(db.$transaction(tx => ensureNiceJobsStaffRoles(tx, "unrelated-division")), /Career Hub is required/);
  console.log("Verified three unassigned operational role presets, scoped seeding and preservation of a customized role.");
}

export async function checkStaffManagement(db: PrismaClient, directorId: string, directorRoleId: string, divisionId: string, companyId: string, brandId: string) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(url.protocol === "postgresql:" && ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/nicejobs_test_[a-f0-9]{32}$/.test(url.pathname));
  await checkStaffRolePresets(db, divisionId);
  const actor = await db.user.findUniqueOrThrow({ where: { id: directorId } });
  const service = createStaffRoleManagement(db), org = { organizationId: divisionId };
  const exercise = await db.permission.create({ data: { key: "nicejobs.fixture.activity", name: "Test activity", scope: "DIVISION" } });
  const senior = await db.permission.create({ data: { key: "nicejobs.fixture.senior", name: "Test restricted approval", scope: "DIVISION" } });
  const manage = await db.permission.findUniqueOrThrow({ where: { key: staffAccessPermission } });
  const grant = (roleId: string, permissionId: string) => db.rolePermission.create({ data: { roleId, permissionId } });
  const existing = await db.permission.findMany({ where: { key: { in: ["user.read", "user.update", "role.read", "person.read", "membership.read", "membership.manage", "membership.assign_role"] } } });
  const manager = await db.role.create({ data: { ...org, key: "nicejobs-fixture-manager", name: "Fixture staff manager", permissions: { create: [...existing, exercise].map(p => ({ permissionId: p.id })) } } });
  const operatorMembership = await db.membership.upsert({ where: { personId_organizationId_scopeKey: { personId: actor.personId!, ...org, scopeKey: "organization" } },
    create: { personId: actor.personId!, ...org }, update: {} });
  await db.membershipRole.create({ data: { membershipId: operatorMembership.id, roleId: manager.id } });
  const operations = await db.role.create({ data: { ...org, name: "Fixture activity operations", key: "nicejobs-fixture-operations", permissions: { create: { permissionId: exercise.id } } } });
  const high = await db.role.create({ data: { ...org, name: "Fixture senior approval", key: "nicejobs-fixture-senior", permissions: { create: { permissionId: senior.id } } } });
  const date = new Date();
  const person = await db.person.create({ data: { displayName: "Test staff operator", metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE" }) } });
  const employee = await db.employment.create({ data: { personId: person.id, companyId, status: "ACTIVE" } });
  const appointment = await db.hrAssignment.create({ data: { employmentId: employee.id, brandId, status: "ACTIVE", startDate: date, designation: "Director" } });
  const account = await db.user.create({ data: { personId: person.id, email: "staff-access@example.invalid", emailVerifiedAt: date, jobsPhoneVerifiedAt: date } });
  const hr = await db.membership.create({ data: { ...org, personId: person.id, scopeKey: "hr-nicejobs-director", roles: { create: { roleId: directorRoleId } } } });
  const outcome = () => requirePortalAccess(db, account.id, "jobs");
  const view = () => service.detail(directorId, appointment.id);
  const change = (expected: string, operation: string, roleId?: string) => service.change(directorId, { appointmentId: appointment.id, expected, operation, roleId, confirmed: true, reason: "Operational access review" });
  await assert.rejects(view);
  assert.equal((await service.manageable(directorId, [appointment.id])).size, 0);
  await grant(manager.id, manage.id);
  const own = await db.hrAssignment.findFirstOrThrow({ where: { employment: { personId: actor.personId! }, brandId } });
  assert.deepEqual([...await service.manageable(directorId, [appointment.id, own.id])], [appointment.id]);
  await assert.rejects(service.detail(directorId, own.id));
  const initial = await view();
  assert(initial.choices.some(r => r.id === operations.id));
  assert(!initial.choices.some(r => [directorRoleId, high.id, manager.id].includes(r.id)));
  await assert.rejects(change(initial.expected, "GRANT", manager.id));
  await assert.rejects(change(initial.expected, "GRANT", high.id));
  await assert.rejects(change(initial.expected, "REMOVE", directorRoleId));
  await change(initial.expected, "GRANT", operations.id);
  assert.equal(await db.membershipRole.count({ where: { membershipId: hr.id } }), 1);
  const effective = async () => (await createAccessContext(account.id, db, undefined, org)).decide(exercise.key, org);
  assert((await effective()).allowed && (await outcome()).directorAppointment);
  await assert.rejects(change(initial.expected, "REVOKE"), /changed/);
  await db.session.create({ data: { userId: account.id, expiresAt: new Date(Date.now() + 3600000) } });
  await change((await view()).expected, "SUSPEND");
  assert.equal((await view()).status, "SUSPENDED");
  assert.equal(await db.session.count({ where: { userId: account.id } }), 0);
  await assert.rejects(outcome, /Your account is suspended/);
  assert(!(await effective()).allowed);
  await change((await view()).expected, "REACTIVATE");
  assert((await effective()).allowed && (await outcome()).directorAppointment);
  await db.session.create({ data: { userId: account.id, expiresAt: new Date(Date.now() + 3600000) } });
  await change((await view()).expected, "REVOKE");
  assert.equal(await db.session.count({ where: { userId: account.id } }), 0);
  await change((await view()).expected, "REMOVE", operations.id);
  assert(!(await effective()).allowed);
  const audits = await db.auditEvent.findMany({ where: { entityId: hr.id, action: { startsWith: "nicejobs.staff." } }, select: { action: true, actorUserId: true, metadata: true } });
  assert.equal(audits.length, 5);
  assert(audits.every(e => e.actorUserId === directorId && JSON.parse(e.metadata!).reason === "Operational access review"));
  const supplemental = await db.membership.findFirstOrThrow({ where: { ...org, personId: person.id, scopeKey: staffRoleMembership } });
  const accountChange = (operation: string, expected: string, targetId = appointment.id) =>
    service.changeAccount(directorId, { targetId, operation, expected, confirmed: true, reason: "Staff account review" });
  const activeAccount = (await view()).account;
  await assert.rejects(accountChange("DELETE", activeAccount.updatedAt.toISOString(), own.id));
  await db.session.create({ data: { userId: account.id, expiresAt: new Date(Date.now() + 3600000) } });
  await accountChange("DEACTIVATE", activeAccount.updatedAt.toISOString());
  const inactive = await view();
  assert.equal(inactive.account.status, "SUSPENDED");
  assert.equal(inactive.sessions.length, 0);
  await assert.rejects(outcome);
  await assert.rejects(change(inactive.expected, "GRANT", operations.id));
  await accountChange("REACTIVATE", inactive.account.updatedAt.toISOString());
  assert((await outcome()).directorAppointment);
  await accountChange("DELETE", (await view()).account.updatedAt.toISOString());
  const closed = await view();
  assert.equal(closed.account.status, "ARCHIVED");
  assert.deepEqual(closed.history.events.map(event => event.action), ["Deleted", "Reactivated", "Deactivated"]);
  assert.equal(closed.status, "ACTIVE", "The appointment membership keeps its history");
  await assert.rejects(accountChange("REACTIVATE", closed.account.updatedAt.toISOString()));
  await assert.rejects(outcome);
  await db.membershipRole.create({ data: { membershipId: supplemental.id, roleId: manager.id } });
  assert(!(await (await createAccessContext(account.id, db, undefined, org)).decide(staffAccessPermission, org)).allowed);
  assert.equal((await service.manageable(directorId, [appointment.id])).size, 0);
  await assert.rejects(view);
  console.log("Verified delegated staff role updates, protected authority, effective access, session revocation, and suspension/reactivation against the HR appointment.");
}
