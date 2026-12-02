import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@server/controllers/http/api/ready";
import { verifyDatabaseReadiness } from "@server/services/security/readiness";
const { storageAvailable } = vi.hoisted(() => ({ storageAvailable: vi.fn() }));
vi.mock("@server/services/nicejobs/content-storage", () => ({ privateContentStorage: () => ({ available: storageAvailable }) }));

vi.mock("@server/services/security/readiness", () => ({ verifyDatabaseReadiness: vi.fn() }));
vi.mock("@server/services/security/diagnostics", () => ({
  safeDiagnostic: () => "fixture-id", failureReason: () => "operation_failed"
}));

beforeEach(() => {
  vi.clearAllMocks();
  const valid = {
    NODE_ENV: "production", DATABASE_URL: "postgresql://localhost/test",
    APP_ORIGIN: "https://nicejobs.online", AUTH_SECRET: "a".repeat(48), AUTH_COOKIE_SECURE: "true",
    DEV_BOOTSTRAP_PASSWORD: undefined, NICEJOBS_PIN_PEPPER: "p".repeat(48),
    NICEJOBS_EMAIL_AUTH_ENABLED: "true", NICEJOBS_AUTH_FROM: "auth@example.test",
    RESEND_API_KEY: "fixture-api-key", NICEJOBS_OTP_SECRET: "o".repeat(48)
  };
  for (const [key, value] of Object.entries(valid)) vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());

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
  storageAvailable.mockRejectedValueOnce(new Error("R2 unavailable"));
  expect((await GET()).status).toBe(503);
});
