import type { PrismaClient } from "@prisma/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hashJobsPin } from "@server/services/auth/jobs-pin";
import { createAuthenticationService } from "@server/services/auth/service";
import { RateLimitError, securityKey } from "@server/services/security/rate-limit";
import { isActiveNiceJobsDirectorIdentity } from "@server/services/portals/nicejobs-director-access";

vi.mock("@server/services/portals/policy", () => ({ requirePortalAccess: vi.fn(async () => ({ divisionId: "division", directorAppointment: true })) }));

const metadata = JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT",
  staffOnboarding: "ACTIVE", staffVerificationMethod: "LOCAL_PIN" });
const identity = { userId: "local-admin", userStatus: "ACTIVE", personStatus: "ACTIVE",
  personMetadata: metadata, emailVerifiedAt: null, phoneVerifiedAt: null };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
  vi.stubEnv("NICEJOBS_POSTGRES_URL", undefined);
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/local_admin_test");
  vi.stubEnv("NICEJOBS_LOCAL_PIN_ADMIN_ID", identity.userId);
  vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", "true");
  vi.stubEnv("NICEJOBS_PIN_PEPPER", "fixture-only-pepper-for-local-admin-tests");
});
afterEach(() => vi.unstubAllEnvs());

it.each([
  ["minute", 10], ["15m", 20], ["day", 30],
] as const)("allows the final participant PIN attempt in the %s window and limits the next one", async (window, limit) => {
  vi.stubEnv("NODE_ENV", "test");
  const phone = "+12025550148";
  const bucket = securityKey("nicejobs:pin:account:" + window, phone);
  let attempts = limit - 1;
  const db = {
    $queryRaw: vi.fn(async (...query: unknown[]) => [{ count: query.includes(bucket) ? ++attempts : 1 }]),
    user: { findUnique: vi.fn().mockResolvedValue(null) },
    auditEvent: { create: vi.fn() },
  };
  const service = createAuthenticationService(db as unknown as PrismaClient);
  const input = { country: "US", nationalNumber: phone.slice(2), pin: "123456" };
  const secret = "session-fixture-only-secret-for-pin-tests";
  await expect(service.loginJobsPin(input, secret)).resolves.toBeNull();
  expect(db.auditEvent.create).toHaveBeenCalledTimes(1);
  await expect(service.loginJobsPin(input, secret)).rejects.toBeInstanceOf(RateLimitError);
  expect(db.user.findUnique).toHaveBeenCalledTimes(1);
});

it("restricts the PIN-only appointment to the configured active administrator", () => {
  expect(isActiveNiceJobsDirectorIdentity(identity)).toBe(true);
  expect(isActiveNiceJobsDirectorIdentity({ ...identity, userId: "other-admin" })).toBe(false);
  expect(isActiveNiceJobsDirectorIdentity({ ...identity, userStatus: "INACTIVE" })).toBe(false);
  expect(isActiveNiceJobsDirectorIdentity({ ...identity, personStatus: "INACTIVE" })).toBe(false);
  expect(isActiveNiceJobsDirectorIdentity({ ...identity, personMetadata: metadata.replace("HR_APPOINTMENT", "SELF_REGISTRATION") })).toBe(false);
});

it.each([
  ["NODE_ENV", "production"],
  ["NICEJOBS_LOCAL_PIN_ADMIN_ID", undefined],
  ["APP_ORIGIN", "https://nicejobs.online"],
  ["DATABASE_URL", "postgresql://db.example.invalid/local_admin_test"],
  ["DATABASE_URL", "postgresql://localhost/local_admin_test?host=db.example.invalid"],
  ["NICEJOBS_POSTGRES_URL", "postgresql://db.example.invalid/overridden"]
] as const)("rejects the unverified administrator when %s is %s", (key, value) => {
  vi.stubEnv(key, value);
  expect(isActiveNiceJobsDirectorIdentity(identity)).toBe(false);
});

it("requires the correct PIN, rate limits the attempt, and rechecks the local policy for issued sessions", async () => {
  const login = { country: "US", nationalNumber: "2025550147", pin: "391874" };
  const secret = "session-fixture-only-secret-for-admin-pin-tests";
  const user = { id: identity.userId, status: "ACTIVE", email: "admin@example.invalid", emailVerifiedAt: null,
    jobsPhone: "+12025550147", jobsPinHash: await hashJobsPin(login.pin), personId: "person",
    person: { status: "ACTIVE", metadata } };
  const session = { id: "local-session", userId: user.id, user };
  const rows = { $queryRaw: vi.fn(), user: { findUnique: vi.fn().mockResolvedValue(user) }, auditEvent: { create: vi.fn() },
    session: { create: vi.fn().mockResolvedValue(session), findFirst: vi.fn().mockResolvedValue(session) } };
  const dailyKey = securityKey("nicejobs:pin:account:day", user.jobsPhone);
  let dailyAttempts = 0;
  const db = { ...rows, $queryRaw: vi.fn(async (...query: unknown[]) => [{ count: query.includes(dailyKey) ? ++dailyAttempts : 1 }]),
    $transaction: async (work: (tx: typeof rows) => Promise<unknown>) => work(rows) };
  const service = createAuthenticationService(db as unknown as PrismaClient);
  expect(await service.loginJobsPin({ ...login, pin: "111111" }, secret)).toBeNull();
  expect(rows.session.create).not.toHaveBeenCalled();
  expect(db.$queryRaw).toHaveBeenCalled();
  vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", "false");
  dailyAttempts = 59;
  const result = await service.loginJobsPin(login, secret);
  expect(result).toBeTruthy();
  await expect(service.loginJobsPin(login, secret)).rejects.toBeInstanceOf(RateLimitError);
  expect(await service.validate(result!.token, secret, "jobs")).toMatchObject({ userId: user.id, jobsWorkspace: "admin" });
  vi.stubEnv("NICEJOBS_LOCAL_PIN_ADMIN_ID", "a-different-account");
  dailyAttempts = 30;
  await expect(service.loginJobsPin(login, secret)).rejects.toBeInstanceOf(RateLimitError);
  vi.stubEnv("NICEJOBS_LOCAL_PIN_ADMIN_ID", identity.userId);
  vi.stubEnv("NODE_ENV", "production");
  expect(await service.validate(result!.token, secret, "jobs")).toBeNull();
  dailyAttempts = 30;
  await expect(service.loginJobsPin(login, secret)).rejects.toBeInstanceOf(RateLimitError);
  dailyAttempts = 0;
  expect(await service.loginJobsPin(login, secret)).toBeNull();
});
