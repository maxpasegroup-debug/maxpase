import { afterEach, expect, it, vi } from "vitest";
import { configuredNiceJobsAdminEmail, defaultNiceJobsAdminEmail, isConfiguredNiceJobsAdminEmail } from "@server/services/nicejobs/admin-account";

afterEach(() => vi.unstubAllEnvs());

it("designates the installation administrator by email with an environment override", () => {
  vi.stubEnv("NICEJOBS_ADMIN_EMAIL", undefined);
  expect(configuredNiceJobsAdminEmail()).toBe(defaultNiceJobsAdminEmail);
  expect(isConfiguredNiceJobsAdminEmail(" NICEJOBS2025@gmail.com ")).toBe(true);
  expect(isConfiguredNiceJobsAdminEmail("other@example.invalid")).toBe(false);
  expect(isConfiguredNiceJobsAdminEmail(null)).toBe(false);
  vi.stubEnv("NICEJOBS_ADMIN_EMAIL", " Owner@Example.Invalid ");
  expect(configuredNiceJobsAdminEmail()).toBe("owner@example.invalid");
  expect(isConfiguredNiceJobsAdminEmail("owner@example.invalid")).toBe(true);
  expect(isConfiguredNiceJobsAdminEmail(defaultNiceJobsAdminEmail)).toBe(false);
});
