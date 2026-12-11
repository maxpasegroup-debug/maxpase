import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterEach, expect, it, vi } from "vitest";
import { RateLimitError } from "@server/services/security/rate-limit";
import { applicantAccess, ApplicantContactConflict, applicantPermissionKeys, createApplicantAccess } from "@server/services/nicejobs/applicant-access";
import { jobsPhoneLoginAction, jobsPhoneSignupAction, jobsPinResetAction, jobsVerifyEmailAction } from "@server/controllers/forms/portal";
import { authenticationService } from "@server/services/auth/service";
import { JobsAccountRestricted } from "@server/services/auth/jobs-account-status";
import { jobsEmailAuth } from "@server/services/auth/jobs-email-auth";
import { hasJobsRegistrationProof } from "@server/services/auth/jobs-registration-proof";
import { createContext, requests } from "@server/http/context";
import { hasJobsIntroCompletion, setJobsIntroCompletion } from "@server/services/auth/jobs-intro-proof";
import { skipJobsIntroduction } from "@server/services/nicejobs/intro-skip";

const input = {
  displayName: "Test Applicant", email: "applicant@example.invalid", country: "US",
  nationalNumber: "2025550147", acknowledge: true, pin: "390572", confirmPin: "390572"
};
const company = { id: "company", type: "COMPANY", status: "ACTIVE", company: { status: "ACTIVE" } };
const career = { id: "division", parentId: company.id, slug: "aira-career-hub", type: "DIVISION", status: "ACTIVE" };
const product = { name: "Nice Jobs", status: "ACTIVE", divisionId: career.id, division: career };
const permissions = applicantPermissionKeys.map(key => ({ id: key, key, scope: "GROUP" }));

function fixture() {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", "true");
  vi.stubEnv("NICEJOBS_PIN_PEPPER", "fixture-only-pepper-for-registration-tests");
  const db = {
    organization: {
      findUnique: vi.fn().mockResolvedValue(company),
      upsert: vi.fn().mockResolvedValueOnce({ group: { id: "group" } }).mockResolvedValueOnce(company).mockResolvedValueOnce(career)
    },
    product: { findUnique: vi.fn().mockResolvedValue(product), upsert: vi.fn().mockResolvedValue(product) },
    permission: { findMany: vi.fn().mockResolvedValue(permissions), upsert: vi.fn() },
    role: { findUnique: vi.fn(), create: vi.fn().mockResolvedValue({
      id: "role", status: "ACTIVE", principalType: "HUMAN", canonical: false, permissions: permissions.map(permission => ({ permission }))
    }) },
    niceJobsRegistration: { create: vi.fn() },
    person: { findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn().mockResolvedValue({ id: "person" }) },
    user: { findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn().mockResolvedValue({ id: "user" }) },
    membership: { create: vi.fn().mockResolvedValue({ id: "membership" }) },
    auditEvent: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({ id: "audit" }) },
    operationalEvent: { create: vi.fn() }
  };
  const client = {
    user: db.user,
    $queryRaw: vi.fn().mockResolvedValue([{ count: 1 }]),
    $transaction: vi.fn((run: (tx: typeof db) => Promise<unknown>) => run(db))
  };
  return { db, client, register: createApplicantAccess(client as unknown as PrismaClient).register };
}

afterEach(() => vi.unstubAllEnvs());

it("allows local PIN signup with an explicitly deleted account’s contacts", async () => {
  const { register, db } = fixture();
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/registration_test");
  const deleted = { id: "closed-account", status: "ARCHIVED" };
  db.user.findUnique.mockImplementation(({ where }) => where.status === "ACTIVE" ? null : deleted);
  db.person.findUnique.mockResolvedValue({ id: "old-person", users: [deleted] });
  db.auditEvent.findMany.mockResolvedValue([{ action: "nicejobs.account.deleted", entityId: deleted.id }]);
  expect(await register(input, true)).toEqual({ userId: "user" });
  expect(db.user.create).toHaveBeenCalledOnce();
  expect(db.person.create).toHaveBeenCalledOnce();
});

it.each(["unrelated archive", "shared profile", "unlinked profile"])("protects signup contacts held by a %s", async kind => {
  const { register, db } = fixture();
  const archived = { id: "archived", status: "ARCHIVED" };
  const active = { id: "other-account", status: "ACTIVE" };
  db.user.findUnique.mockResolvedValue(archived);
  db.person.findUnique.mockResolvedValue({ id: "person", users:
    kind === "shared profile" ? [archived, active] : kind === "unlinked profile" ? [] : [archived] });
  if (kind !== "unrelated archive") db.auditEvent.findMany.mockResolvedValue([{ action: "nicejobs.account.deleted", entityId: archived.id }]);
  await expect(register(input)).rejects.toThrow("contact details");
  expect(db.person.updateMany).not.toHaveBeenCalled();
  expect(db.user.updateMany).not.toHaveBeenCalled();
  expect(db.user.create).not.toHaveBeenCalled();
});

it("reports input errors separately from rejected credentials and database outages at sign-in", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/login_test");
  const login = vi.spyOn(authenticationService, "loginJobsPin").mockResolvedValue(null);
  const form = new FormData();
  form.set("country", input.country);
  form.set("nationalNumber", input.nationalNumber);
  form.set("pin", input.pin);
  try {
    await requests.run(createContext(new Headers({ host: "localhost:3000", origin: "http://localhost:3000" })), async () => {
      expect((await jobsPhoneLoginAction({}, form)).error).toContain("don’t match");
      for (const status of ["deactivated", "suspended"] as const) {
        login.mockRejectedValueOnce(new JobsAccountRestricted(status));
        expect((await jobsPhoneLoginAction({}, form)).error).toBe(`Your account is ${status}. Contact support for help.`);
      }
      form.set("pin", "12");
      expect((await jobsPhoneLoginAction({}, form)).error).toContain("six-digit PIN");
      form.delete("country");
      expect((await jobsPhoneLoginAction({}, form)).error).toContain("Select your country");
      expect(login).toHaveBeenCalledTimes(5);
      login.mockRejectedValueOnce(Object.assign(new Error("Cannot reach the PostgreSQL server"), { code: "P1001" }));
      expect((await jobsPhoneLoginAction({}, form)).error).toBe("We couldn’t sign you in. Please try again in a few minutes.");
    });
  } finally {
    login.mockRestore();
  }
});

it("gives retry guidance for the current PIN recovery step during an outage", async () => {
  const outage = Object.assign(new Error("Connection timed out"), { code: "P1002" });
  const begin = vi.spyOn(jobsEmailAuth, "beginPinReset").mockRejectedValueOnce(outage);
  const complete = vi.spyOn(jobsEmailAuth, "completePinReset").mockRejectedValueOnce(outage);
  try {
    await requests.run(createContext(new Headers({ host: "localhost:3000", origin: "http://localhost:3000" })), async () => {
      const form = new FormData();
      form.set("email", input.email);
      expect(await jobsPinResetAction({}, form)).toEqual({ error: "We couldn’t send your recovery code. Please try again in a few minutes." });
      const challengeId = randomUUID();
      form.set("step", "VERIFY");
      form.set("challengeId", challengeId);
      expect(await jobsPinResetAction({}, form)).toEqual({ challengeId, error: "We couldn’t reset your PIN. Please try again in a few minutes." });
    });
  } finally {
    begin.mockRestore();
    complete.mockRestore();
  }
});

it("registers a development PIN applicant when the database has no signup setup", async () => {
  const { db, register } = fixture();
  db.organization.findUnique.mockResolvedValueOnce(null);
  db.product.findUnique.mockResolvedValueOnce(null);
  db.permission.findMany.mockResolvedValueOnce([]);
  await expect(register(input, true)).resolves.toEqual({ userId: "user" });
  expect(db.organization.upsert.mock.calls.map(([query]) => query.where.slug)).toEqual(["maxpase-group", "aira-skill-city", "aira-career-hub"]);
  expect(db.product.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ slug: "nice-jobs", divisionId: career.id }) }));
  expect(db.permission.upsert.mock.calls.map(([query]) => query.create.key).sort()).toEqual([...applicantPermissionKeys].sort());
  expect(db.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ jobsPinHash: expect.stringMatching(/^\$argon2/) }) });
});

it.each(["watched", "skipped"])("records a %s introduction before production signup and starts email verification", async outcome => {
  const { db, register } = fixture();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEV_BOOTSTRAP_PASSWORD", undefined);
  const origin = "https://nicejobs.online";
  for (const [key, value] of Object.entries({
    APP_ORIGIN: origin, AUTH_COOKIE_SECURE: "true", DATABASE_URL: "postgresql://localhost/registration_test",
    AUTH_SECRET: "fixture-only-secret-for-signup-tests", NICEJOBS_EMAIL_AUTH_ENABLED: "true",
    NICEJOBS_AUTH_FROM: "sender@example.invalid", RESEND_API_KEY: "fixture-only-email-api-key",
    NICEJOBS_OTP_SECRET: "fixture-only-secret-for-email-code-tests"
  })) vi.stubEnv(key, value);
  const registration = vi.spyOn(applicantAccess, "register").mockImplementation(register);
  const challengeId = randomUUID();
  const delivery = vi.spyOn(jobsEmailAuth, "beginRegistration").mockResolvedValue({ challengeId });
  try {
    await requests.run(createContext(new Headers({ host: "nicejobs.online", origin })), async () => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ ...input, acknowledge: "on" })) form.set(key, value);
      await expect(jobsPhoneSignupAction({}, form)).rejects.toMatchObject({ location: "/signup/introduction" });
      expect(db.user.create).not.toHaveBeenCalled();
      const sessionId = randomUUID();
      if (outcome === "watched") await setJobsIntroCompletion(sessionId, "en");
      else await skipJobsIntroduction(0);
      form.set("email", "invalid");
      expect((await jobsPhoneSignupAction({}, form)).error).toContain("Check your name, country, phone and email.");
      expect(delivery).not.toHaveBeenCalled();
      form.set("email", input.email);
      expect(await jobsPhoneSignupAction({}, form)).toMatchObject({ pendingVerification: true, challengeId });
      expect(delivery).toHaveBeenCalledWith("user");
      expect(db.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ jobsPinHash: null }) });
      expect(db.niceJobsRegistration.create).toHaveBeenCalledWith({ data: expect.objectContaining(
        outcome === "watched" ? { introSessionId: sessionId, introLanguage: "en", introCompletedAt: expect.any(Date) }
          : { introSessionId: null, introLanguage: null, introCompletedAt: null }
      ) });
      expect(await hasJobsRegistrationProof(challengeId)).toBe(true);
    });
  } finally {
    registration.mockRestore();
    delivery.mockRestore();
  }
});

it("opens PIN setup only after successful registration OTP verification", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/registration_test");
  const verification = vi.spyOn(jobsEmailAuth, "completeRegistration");
  const form = new FormData();
  form.set("challengeId", randomUUID());
  form.set("code", "123456");
  try {
    await requests.run(createContext(new Headers({ host: "localhost:3000", origin: "http://localhost:3000" })), async () => {
      await setJobsIntroCompletion("previous-registration", "en");
      verification.mockRejectedValueOnce(new Error("Expired code"));
      expect(await jobsVerifyEmailAction({}, form)).toMatchObject({ error: expect.stringContaining("Invalid or expired code") });
      const now = new Date();
      verification.mockResolvedValueOnce({ jobsWorkspace: "participant", token: "verified-session", session: {
        id: "session", userId: "applicant", createdAt: now, expiresAt: new Date(now.getTime() + 3600000)
      } });
      await expect(jobsVerifyEmailAction({}, form)).rejects.toMatchObject({
        status: 303, location: "/sites/jobs/signup/setup-pin"
      });
      expect(await hasJobsIntroCompletion()).toBe(false);
    });
  } finally {
    verification.mockRestore();
  }
});

it("opens the application after local PIN registration", async () => {
  const { register } = fixture();
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/registration_test");
  const registration = vi.spyOn(applicantAccess, "register").mockImplementation(register);
  const now = new Date();
  const login = vi.spyOn(authenticationService, "loginJobsPin").mockResolvedValueOnce({
    jobsWorkspace: "participant", token: "test-session", session: { id: "session", userId: "user", createdAt: now, expiresAt: new Date(now.getTime() + 3600000) }
  });
  try {
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...input, acknowledge: "on", acceptLegal: "on" })) form.set(key, value);
    await requests.run(createContext(new Headers({ host: "localhost:3000", origin: "http://localhost:3000" })), async () => {
      await setJobsIntroCompletion(randomUUID(), "en");
      await expect(jobsPhoneSignupAction({}, form)).rejects.toMatchObject({
        status: 303, location: "/sites/jobs/signup/about-you"
      });
    });
  } finally {
    registration.mockRestore();
    login.mockRestore();
  }
});

it("keeps a completed introduction valid for retry after the PostgreSQL connection times out", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", "true");
  vi.stubEnv("NICEJOBS_PIN_PEPPER", "fixture-only-pepper-for-registration-tests");
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/registration_test");
  const form = new FormData();
  for (const [key, value] of Object.entries({ ...input, acknowledge: "on", acceptLegal: "on" })) form.set(key, value);
  const outage = Object.assign(new Error("Database connection timed out"), { code: "P1002" });
  const register = vi.spyOn(applicantAccess, "register").mockRejectedValue(outage);
  try {
    await requests.run(createContext(new Headers({ host: "localhost:3000", origin: "http://localhost:3000" })), async () => {
      await setJobsIntroCompletion("test-session", "en");
      const result = await jobsPhoneSignupAction({}, form);
      expect(result.error).toBe("We couldn’t finish setting up your account. Please try again in a few minutes.");
      expect(await hasJobsIntroCompletion()).toBe(true);
    });
  } finally {
    register.mockRestore();
  }
});

it("preserves an existing restriction in development", async () => {
  const { db, register } = fixture();
  db.product.findUnique.mockResolvedValueOnce({ ...product, status: "ARCHIVED" });
  await expect(register(input, true)).rejects.toThrow("active Nice Jobs product");
  expect(db.product.upsert).not.toHaveBeenCalled();
  expect(db.user.create).not.toHaveBeenCalled();
});

it("keeps ordinary registration read-only for missing company setup", async () => {
  const { db, register } = fixture();
  db.organization.findUnique.mockResolvedValueOnce(null);
  await expect(register({ ...input, pin: undefined, confirmPin: undefined })).rejects.toThrow("active AIRA");
  expect(db.organization.upsert).not.toHaveBeenCalled();
  expect(db.user.create).not.toHaveBeenCalled();
});

it("keeps reserved addresses out of public signup", async () => {
  const { db, register } = fixture();
  await expect(register({ ...input, email: "BOSS@nicejobs.online" }, true)).rejects.toBeInstanceOf(ApplicantContactConflict);
  expect(db.user.create).not.toHaveBeenCalled();
});

it("retries an internal unique conflict without reporting an existing account", async () => {
  const { db, client, register } = fixture();
  client.$transaction.mockRejectedValueOnce(Object.assign(new Error("unique index"), { code: "P2002" }));
  await expect(register(input, true)).resolves.toEqual({ userId: "user" });
  expect(db.user.create).toHaveBeenCalledOnce();
});

it("allows development PIN signup immediately with exhausted counters and enforces them in production", async () => {
  const { client, register } = fixture();
  client.$queryRaw.mockResolvedValue([{ count: 1000 }]);
  await expect(register(input, true)).resolves.toEqual({ userId: "user" });
  expect(client.$queryRaw).not.toHaveBeenCalled();

  vi.stubEnv("NODE_ENV", "production");
  await expect(register(input)).rejects.toBeInstanceOf(RateLimitError);
});
