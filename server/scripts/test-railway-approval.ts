import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { createAdminPermissions } from "@server/services/nicejobs/admin-permissions";
import { digest } from "@server/services/auth/railway-approval";
import { createAccessContext } from "@server/services/authorization/engine";
import { niceJobsCompanyPermissions } from "@server/services/authorization/registry";

export async function checkRailwayApproval(db: PrismaClient, userId: string, sessionId: string, companyId: string, membershipId: string, managerId: string) {
  // The fixture creates its first admin after migrating. Apply the same recipient selection as an existing installation.
  const migration = await readFile("models/prisma/migrations/20261217010000_nicejobs_railway_approval/migration.sql", "utf8");
  await db.$executeRawUnsafe(migration.slice(migration.indexOf("WITH candidates AS")));
  const target = await db.niceJobsRailwayApproval.findUniqueOrThrow({ where: { companyId } });
  assert.equal(target.membershipId, membershipId);
  assert.equal(target.userId, userId);
  const workspace = "test-workspace", owner = "test-owner";
  Object.assign(process.env, { NICEJOBS_RAILWAY_CLIENT_ID: "test-client", NICEJOBS_RAILWAY_CLIENT_SECRET: "test-secret",
    NICEJOBS_RAILWAY_APPROVER_ID: owner, NICEJOBS_RAILWAY_WORKSPACE_ID: workspace });
  let role = "MEMBER", account = owner, selectedWorkspace = workspace, pkce = "", calls = 0;
  const permissions = createAdminPermissions(db, async (url, init) => {
    calls++;
    if (String(url).endsWith("/oauth/token")) {
      assert.equal(digest((init!.body as URLSearchParams).get("code_verifier")!), pkce);
      return Response.json({ token_type: "Bearer", access_token: "test-access" });
    }
    assert.equal(new Headers(init!.headers).get("Authorization"), "Bearer test-access");
    const { query } = JSON.parse(String(init!.body));
    assert.equal(query.replace(/\s/g, ""), "queryApproval{me{idworkspaces{idmembers{idrole}}}}");
    return Response.json({ data: { me: { id: account, workspaces: [
      { id: "another-selected-workspace", members: [{ id: account, role: "ADMIN" }] },
      { id: selectedWorkspace, members: [{ id: "another-member", role: "ADMIN" }, { id: account, role }] },
    ] } } });
  });
  const start = async () => {
    const url = new URL(await permissions.startRailway(userId, sessionId));
    assert.equal(url.origin, "https://backboard.railway.com");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("scope"), "openid email profile workspace:viewer");
    pkce = url.searchParams.get("code_challenge")!;
    return url.searchParams.get("state")!;
  };
  const verify = (state: string) => permissions.verifyRailway(userId, sessionId, state, "provider-code");
  const confirm = () => permissions.confirmRailway(userId, sessionId);
  let state = await start();
  await assert.rejects(confirm);
  await assert.rejects(permissions.verifyRailway(userId, "other-session", state, "provider-code"));
  await assert.rejects(permissions.verifyRailway(managerId, sessionId, state, "provider-code"));
  await assert.rejects(verify("x".repeat(43)));
  assert.equal(calls, 0);
  await assert.rejects(verify(state), { reason: "role" });
  role = "ADMIN";
  account = "another-admin";
  await assert.rejects(verify(state), { reason: "account" });
  account = owner;
  selectedWorkspace = "another-workspace";
  await assert.rejects(verify(state), { reason: "workspace" });
  selectedWorkspace = workspace;
  const previous = state;
  state = await start();
  await assert.rejects(verify(previous));
  await verify(state);
  await assert.rejects(verify(state));
  assert.equal((await permissions.read(userId, sessionId)).railway?.verified, true);
  assert.equal((await permissions.read(userId)).accounts[0].approved.length, 0);
  await assert.rejects(permissions.confirmRailway(userId, "other-session"));
  await db.niceJobsRailwayApproval.update({ where: { companyId }, data: { expiresAt: new Date(0) } });
  await assert.rejects(confirm);
  await verify(await start());
  await db.membership.update({ where: { id: membershipId }, data: { updatedAt: new Date() } });
  await assert.rejects(confirm);
  await verify(await start());
  const attempts = await Promise.allSettled([confirm(), confirm()]);
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  const access = await createAccessContext(userId, db);
  for (const p of niceJobsCompanyPermissions) await access.requireAccess(p.key, { organizationId: companyId });
  await assert.rejects(access.requireAccess("membership.manage", { organizationId: companyId }));
  const event = await db.auditEvent.findFirstOrThrow({ where: { actorUserId: userId, entityId: membershipId, action: "nicejobs.admin.company_access_granted" } });
  assert.equal(JSON.parse(event.metadata!).railwayUserId, owner);
  assert.equal(JSON.parse(event.metadata!).railwayWorkspaceId, workspace);
  const row = (await permissions.read(userId)).accounts[0];
  await permissions.change(managerId, { operation: "REVOKE_COMPANY", reason: "Test revocation", confirmed: true, membershipId, expected: row.expected });
  await assert.rejects(start);
  await assert.rejects(confirm);
  assert.equal((await permissions.read(userId, sessionId)).railway, null);
  console.log("Verified Railway identity, target, session, expiry, final confirmation, concurrent consumption and post-revocation closure.");
}
