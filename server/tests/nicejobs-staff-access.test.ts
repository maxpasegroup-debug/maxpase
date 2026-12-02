import type { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { BOSS_EMAIL } from "@server/services/group/identity";
import { createStaffRoleManagement } from "@server/services/nicejobs/staff-role-management";
import { staffAccessPermission } from "@server/services/authorization/nicejobs-staff";

const context = vi.hoisted(() => ({ access: vi.fn(), portal: vi.fn() }));
vi.mock("@server/services/authorization/engine", async original => ({
  ...await original<typeof import("@server/services/authorization/engine")>(), createAccessContext: context.access,
}));
vi.mock("@server/services/portals/policy", () => ({ requirePortalAccess: context.portal }));

function fixture(email: string) {
  const now = new Date("2026-11-20T00:00:00Z"), operation = vi.fn(async () => ({ count: 1 }));
  const requireAccess = vi.fn(async (_: string, _scope: { organizationId: string }) => undefined);
  const ctx = { user: { id: "test-actor", personId: "actor-person" }, requireAccess, requireDelegation: vi.fn(async () => undefined) };
  context.access.mockResolvedValue(ctx);
  context.portal.mockResolvedValue({ companyId: "company", divisionId: "career", directorAppointment: false, ctx });
  const basic = ["organization.read", "nicejobs.command.read", "nicejobs.job.read", "nicejobs.knowledge.read", "nicejobs.knowledge.manage", "nicejobs.workspace.read"];
  const baseRole = { id: "base-role", key: "nicejobs-director", organizationId: "career", principalType: "HUMAN", name: "Director",
    status: "ACTIVE", permissions: basic.map(key => ({ permission: { key, scope: "GROUP" } })) };
  const membership = { id: "hr", organizationId: "career", projectId: null, scopeKey: "hr-nicejobs-director", scope: "ORGANIZATION",
    status: "ACTIVE", updatedAt: now, roles: [{ role: baseRole }] };
  const person = { id: "target-person", displayName: "Target staff", status: "ACTIVE", memberships: [membership],
    metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE" }),
    users: [{ id: "target", status: "ACTIVE", emailVerifiedAt: now, jobsPhoneVerifiedAt: now }] };
  const transaction = {
    organization: { findUnique: async () => ({ id: "root", type: "GROUP", parentId: null }) },
    user: { findUnique: async () => ({ email }) },
    hrAssignment: { findMany: async () => [{ id: "appointment", employment: { person } }] },
    membership: { updateMany: operation }, session: { deleteMany: vi.fn(async () => ({ count: 3 })) },
    auditEvent: { create: vi.fn(async () => ({})) },
  };
  const client = { $transaction: (work: (db: typeof transaction) => Promise<unknown>) => work(transaction) } as unknown as PrismaClient;
  const service = createStaffRoleManagement(client);
  const revoke = () => service.change("test-actor", { appointmentId: "appointment", expected: now.toISOString(), operation: "REVOKE", reason: "Lost device review", confirmed: true });
  return { ...transaction, ctx, revoke };
}

it("requires both the canonical corporate identity and its root authority before revoking a staff session", async () => {
  const real = fixture(BOSS_EMAIL);
  await real.revoke();
  expect(real.ctx.requireAccess).toHaveBeenCalledWith("boss.access", { organizationId: "root" });
  expect(real.ctx.requireAccess).toHaveBeenCalledWith("executive.read", { organizationId: "root" });
  expect(real.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "target", expiresAt: { gt: expect.any(Date) } } });
  expect(real.auditEvent.create.mock.calls[0]).toMatchObject([{ data: { action: "nicejobs.staff.revoke", metadata: expect.stringContaining('"sessionsRevoked":3') } }]);

  const other = fixture("ordinary@example.invalid");
  await expect(other.revoke()).rejects.toThrow(AccessError);
  expect(other.membership.updateMany).not.toHaveBeenCalled();
  const revoked = fixture(BOSS_EMAIL);
  revoked.ctx.requireAccess.mockImplementation(async key => { if (key === "boss.access") throw new AccessError("Access denied"); });
  await expect(revoked.revoke()).rejects.toThrow(AccessError);
  expect(revoked.session.deleteMany).not.toHaveBeenCalled();
});

it("requires the staff-management grant on the Jobs division for an appointed Director", async () => {
  const test = fixture("director@example.invalid");
  context.portal.mockResolvedValue({ companyId: "company", divisionId: "career", directorAppointment: true, ctx: test.ctx });
  test.ctx.requireAccess.mockImplementation(async key => { if (key === staffAccessPermission) throw new AccessError("Access denied"); });
  await expect(test.revoke()).rejects.toThrow(AccessError);
  expect(test.ctx.requireAccess).toHaveBeenCalledWith(staffAccessPermission, { organizationId: "career" });
  expect(test.membership.updateMany).not.toHaveBeenCalled();
});
