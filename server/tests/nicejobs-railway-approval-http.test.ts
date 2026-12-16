import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { callback, confirm, start } from "@server/controllers/http/api/nicejobs/railway-approval";
import { approvalOrigin, callbackPath, permissionPanel, RailwayApprovalError } from "@server/services/auth/railway-approval";

const mocks = vi.hoisted(() => ({ identity: vi.fn(), verify: vi.fn(), grant: vi.fn(), start: vi.fn() }));
vi.mock("@server/services/portals/session", () => ({ getAuthorizedPortalSession: mocks.identity }));
vi.mock("@server/services/nicejobs/admin-permissions", () => ({ adminPermissions: {
  verifyRailway: mocks.verify, confirmRailway: mocks.grant, startRailway: mocks.start,
} }));
vi.mock("@server/services/security/rate-limit", async actual => ({
  ...await actual<typeof import("@server/services/security/rate-limit")>(), consumeSecurityBudget: vi.fn(),
}));

function request(path: string, method = "GET", headers: Record<string, string> = {}) {
  return new Request(approvalOrigin + path, { method, headers: { host: "nicejobs.online", ...headers } });
}
beforeEach(() => {
  vi.clearAllMocks();
  for (const key of ["CLIENT_ID", "CLIENT_SECRET", "APPROVER_ID", "WORKSPACE_ID"]) vi.stubEnv("NICEJOBS_RAILWAY_" + key, "fixture");
  vi.stubEnv("AUTH_SECRET", "x".repeat(32));
  mocks.identity.mockResolvedValue({ access: { directorAppointment: true }, session: { userId: "existing", sessionId: "session" } });
});
afterEach(() => vi.unstubAllEnvs());

it("requires the admin appointment and exact production host", async () => {
  expect((await start(request("/start", "POST", { host: "localhost" }))).status).toBe(403);
  mocks.identity.mockResolvedValue({ access: {}, session: { userId: "other" } });
  expect((await start(request("/start", "POST"))).status).toBe(403);
  expect(mocks.start).not.toHaveBeenCalled();
});

it("returns cancellations and issuer mismatches to the panel without exchanging a code", async () => {
  const denied = await callback(request(callbackPath + "?error=access_denied"));
  expect(denied.headers.get("location")).toBe(permissionPanel + "?railway=cancelled");
  const invalid = await callback(request(callbackPath + "?iss=https://other.invalid&code=private"));
  expect(invalid.headers.get("location")).toBe(permissionPanel + "?railway=failed");
  expect(mocks.verify).not.toHaveBeenCalled();
  expect(mocks.grant).not.toHaveBeenCalled();
});

it("requires a separate explicit confirmation after a valid callback", async () => {
  const result = await callback(request(callbackPath + "?code=example&state=proof"));
  expect(result.headers.get("location")).toBe(permissionPanel + "?railway=review");
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(mocks.verify).toHaveBeenCalledWith("existing", "session", "proof", "example");
  expect((await confirm(request("/confirm", "POST"))).status).toBe(400);
  expect(mocks.grant).not.toHaveBeenCalled();
  expect((await confirm(request("/confirm", "POST", { "x-nicejobs-approval": "confirm-including-finance" }))).status).toBe(200);
  expect(mocks.grant).toHaveBeenCalledWith("existing", "session");
});

it("reports the failed verification step without returning raw provider details", async () => {
  const url = callbackPath + "?code=private-code&state=private-state";
  for (const reason of ["exchange", "workspace_lookup", "workspace", "role", "account", "session"] as const) {
    mocks.verify.mockRejectedValueOnce(new RailwayApprovalError(reason));
    expect((await callback(request(url))).headers.get("location")).toBe(permissionPanel + "?railway=" + reason);
  }
  mocks.verify.mockRejectedValueOnce(new Error("sensitive provider details"));
  expect((await callback(request(url))).headers.get("location")).toBe(permissionPanel + "?railway=failed");
  expect(mocks.grant).not.toHaveBeenCalled();
});
