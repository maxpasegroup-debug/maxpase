import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@server/controllers/http/api/ready";
import { verifyDatabaseReadiness } from "@server/services/security/readiness";
const bucketRequest = vi.fn();

vi.mock("@server/services/security/readiness", () => ({ verifyDatabaseReadiness: vi.fn() }));
vi.mock("@server/services/security/diagnostics", () => ({
  safeDiagnostic: () => "fixture-id", failureReason: () => "operation_failed"
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", bucketRequest.mockResolvedValue(new Response(null, { status: 200 })));
  const valid = {
    NODE_ENV: "production", DATABASE_URL: "postgresql://localhost/test",
    APP_ORIGIN: "https://nicejobs.online", AUTH_SECRET: "a".repeat(48), AUTH_COOKIE_SECURE: "true",
    DEV_BOOTSTRAP_PASSWORD: undefined, NICEJOBS_PIN_PEPPER: "p".repeat(48),
    NICEJOBS_EMAIL_AUTH_ENABLED: "true", NICEJOBS_AUTH_FROM: "auth@example.test",
    RESEND_API_KEY: "fixture-api-key", NICEJOBS_OTP_SECRET: "o".repeat(48),
    R2_ACCOUNT_ID: "a".repeat(32), R2_BUCKET: "private-files", R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret", NICEJOBS_R2_LOCAL_ENDPOINT: undefined, NICEJOBS_ALLOW_UNCONFIGURED_R2: undefined
  };
  for (const [key, value] of Object.entries(valid)) vi.stubEnv(key, value);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function clearBucketSettings() {
  for (const name of ["R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) vi.stubEnv(name, undefined);
}

it.each(["NICEJOBS_PIN_PEPPER", "NICEJOBS_OTP_SECRET", "RESEND_API_KEY", "NICEJOBS_AUTH_FROM", "NICEJOBS_EMAIL_AUTH_ENABLED"])(
  "returns unavailable without %s in production", async key => {
    vi.stubEnv(key, undefined);
    expect((await GET()).status).toBe(503);
    expect(verifyDatabaseReadiness).not.toHaveBeenCalled();
  }
);
it("reports ready only after the database check succeeds", async () => {
  vi.mocked(verifyDatabaseReadiness).mockRejectedValueOnce(new Error("Database unavailable"));
  expect((await GET()).status).toBe(503);
  expect((await GET()).status).toBe(200);
});
it("allows the development workflow with email disabled", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NICEJOBS_EMAIL_AUTH_ENABLED", "false");
  expect((await GET()).status).toBe(200);
});
it("reports unavailable when the private resource bucket is unreachable in production", async () => {
  vi.stubEnv("NICEJOBS_ALLOW_UNCONFIGURED_R2", "true");
  bucketRequest.mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect((await GET()).status).toBe(503);
  expect(bucketRequest).toHaveBeenCalledOnce();
});
it("requires R2 by default and allows an explicit launch without private files", async () => {
  clearBucketSettings();
  expect((await GET()).status).toBe(503);
  vi.stubEnv("NICEJOBS_ALLOW_UNCONFIGURED_R2", "true");
  expect((await GET()).status).toBe(200);
  expect(bucketRequest).not.toHaveBeenCalled();
});
it("requires the bucket when welcome recordings are served from R2", async () => {
  clearBucketSettings();
  vi.stubEnv("NICEJOBS_ALLOW_UNCONFIGURED_R2", "true");
  vi.stubEnv("NICEJOBS_WELCOME_STORAGE", "r2");
  expect((await GET()).status).toBe(503);
});
it.each(["R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "NICEJOBS_R2_LOCAL_ENDPOINT"])(
  "fails on an incomplete R2 configuration containing %s even during deferred setup", async key => {
    clearBucketSettings();
    vi.stubEnv("NICEJOBS_ALLOW_UNCONFIGURED_R2", "true");
    vi.stubEnv(key, "incomplete");
    expect((await GET()).status).toBe(503);
  }
);
it("checks the configured bucket automatically when setup is complete", async () => {
  vi.stubEnv("NICEJOBS_ALLOW_UNCONFIGURED_R2", "true");
  expect((await GET()).status).toBe(200);
  expect(bucketRequest).toHaveBeenCalledOnce();
  expect(bucketRequest.mock.calls[0][0].method).toBe("HEAD");
});
