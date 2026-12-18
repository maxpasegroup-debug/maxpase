import { afterEach, expect, it, vi } from "vitest";
import { configuredNiceJobsPlatformOwnerEmail, defaultNiceJobsPlatformOwnerEmail, isConfiguredNiceJobsPlatformOwnerEmail } from "@server/services/nicejobs/admin-account";

afterEach(() => vi.unstubAllEnvs());

it("designates the installation administrator by email with an environment override", () => {
  vi.stubEnv("NICEJOBS_PLATFORM_OWNER_EMAIL", undefined);
  expect(configuredNiceJobsPlatformOwnerEmail()).toBe(defaultNiceJobsPlatformOwnerEmail);
  expect(isConfiguredNiceJobsPlatformOwnerEmail(" NICEJOBS2025@gmail.com ")).toBe(true);
  expect(isConfiguredNiceJobsPlatformOwnerEmail("other@example.invalid")).toBe(false);
  expect(isConfiguredNiceJobsPlatformOwnerEmail(null)).toBe(false);
  vi.stubEnv("NICEJOBS_PLATFORM_OWNER_EMAIL", " Owner@Example.Invalid ");
  expect(configuredNiceJobsPlatformOwnerEmail()).toBe("owner@example.invalid");
  expect(isConfiguredNiceJobsPlatformOwnerEmail("owner@example.invalid")).toBe(true);
  expect(isConfiguredNiceJobsPlatformOwnerEmail(defaultNiceJobsPlatformOwnerEmail)).toBe(false);
});
