import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { once } from "node:events";
import type { PrismaClient } from "@prisma/client";
import { createApp } from "../app";
import { hashJobsPin } from "../services/auth/jobs-pin";
import { createAdminWorkspaceTools } from "../services/nicejobs/admin-workspace-tools";
import { jobsAdminCookie } from "../services/portals/jobs-workspace";
import { signFormRequest } from "../services/security/form-transport";

export async function checkAdminNotifications(db: PrismaClient, userId: string, roleId: string, companyId: string, divisionId: string) {
  const tools = createAdminWorkspaceTools(db);
  const scope = { companyId, divisionId };
  await db.rolePermission.create({ data: { role: { connect: { id: roleId } }, permission: { connect: { key: "notification.read" } } } });
  const other = await db.user.create({ data: { email: "another-recipient@example.invalid" } });
  const elsewhere = await db.organization.findFirstOrThrow({ where: { parentId: companyId, type: "DIVISION", id: { not: divisionId } } });
  const notice = { organizationId: divisionId, recipientUserId: userId, resourceType: "ORGANIZATION", resourceId: divisionId,
    type: "SYSTEM_EVENT", title: "Review requested", message: "Review a change in your division." };
  const hidden = await Promise.all([
    { recipientUserId: other.id }, { organizationId: elsewhere.id, resourceId: elsewhere.id },
    { expiresAt: new Date(0) }, { resourceType: "TASK", resourceId: "missing-task" },
  ].map((fields, i) => db.notification.create({ data: { ...notice, ...fields, reference: "hidden-" + i } })));
  assert.equal(await tools.hasUnreadNotifications(userId, scope), false);
  const row = await db.notification.create({ data: { ...notice, reference: "assigned-review" } });
  assert.deepEqual((await tools.notifications(userId, scope)).records.map(n => n.id), [row.id]);
  assert.equal(await tools.hasUnreadNotifications(userId, scope), true);

  process.env.NICEJOBS_PIN_PEPPER ??= randomBytes(48).toString("hex");
  const pin = String(randomInt(1000000)).padStart(6, "0");
  await db.user.update({ where: { id: userId }, data: { jobsPhone: "+12025550169", jobsPinHash: await hashJobsPin(pin) } });
  const listener = createApp().listen(0, "127.0.0.1");
  try {
    await once(listener, "listening");
    const address = listener.address();
    assert.ok(address && typeof address === "object");
    const origin = "http://127.0.0.1:" + address.port;
    const post = async (command: string, fields: Record<string, string>, cookie = "") => {
      const path = "/api/jobs/admin/forms/" + command;
      return fetch(origin + path, { method: "POST", redirect: "manual", body: new URLSearchParams(fields),
        headers: { origin, cookie, "x-nicejobs-form-proof": await signFormRequest(path) } });
    };
    const login = await post("portal/jobs-phone-login", { country: "US", nationalNumber: "2025550169", pin });
    const cookie = login.headers.getSetCookie().find(c => c.startsWith(jobsAdminCookie + "="))?.split(";")[0];
    assert.ok(cookie, "Admin must be signed in");
    const mark = async (id: string, read: boolean, overrides = {}) => {
      const res = await post("dashboard/dashboard-notification", { ...scope, realm: "jobs", id, read: String(read), ...overrides }, cookie);
      assert.equal(res.status, 200);
      return (await res.json()).state.ok;
    };
    for (const record of hidden) assert.equal(await mark(record.id, true), false);
    assert.equal(await mark(row.id, true, { divisionId: elsewhere.id }), false);
    assert.equal(await mark(row.id, true), true);
    assert.equal(await mark(row.id, true), true);
    assert.equal(await tools.hasUnreadNotifications(userId, scope), false);
    assert.equal((await tools.notifications(userId, { ...scope, read: "unread" })).records.length, 0);
    assert.deepEqual((await tools.notifications(userId, { ...scope, read: "read" })).records.map(n => n.id), [row.id]);
    assert.equal(await mark(row.id, false), true);
    assert.equal(await tools.hasUnreadNotifications(userId, scope), true);
    assert.equal(await db.operationalEvent.count({ where: { entityId: row.id, eventType: { in: ["notification.read", "notification.unread"] } } }), 2);

    await db.notification.createMany({ data: Array.from({ length: 35 }, (_, i) => ({ ...notice, reference: "page-" + i })) });
    const first = await tools.notifications(userId, { ...scope, read: "unread" });
    assert.ok(first.nextCursor);
    assert.equal(first.records.length, 25);
    assert.equal(await mark(first.nextCursor, true), true);
    const next = await tools.notifications(userId, { ...scope, read: "unread", cursor: first.nextCursor });
    assert.equal(next.records.length, 11);
    assert.equal(next.nextCursor, null);
    assert.equal(new Set([...first.records, ...next.records].map(n => n.id)).size, 36);
    assert.equal(await mark(next.records[0].id, true), true);
    console.log("Verified authenticated admin notification updates, filters, unread indicator, pagination and scope.");
  } finally {
    listener.close();
  }
}
