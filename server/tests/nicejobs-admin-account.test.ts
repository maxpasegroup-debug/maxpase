import { afterEach, expect, it, vi } from "vitest";
import { configuredNiceJobsRailwayAdminEmail, defaultNiceJobsRailwayAdminEmail, isConfiguredNiceJobsRailwayAdminEmail } from "@server/services/nicejobs/admin-account";

afterEach(() => vi.unstubAllEnvs());

it("designates the installation administrator by email with an environment override", () => {
  vi.stubEnv("NICEJOBS_RAILWAY_ADMIN_EMAIL", undefined);
  expect(configuredNiceJobsRailwayAdminEmail()).toBe(defaultNiceJobsRailwayAdminEmail);
  expect(isConfiguredNiceJobsRailwayAdminEmail(" NICEJOBS2025@gmail.com ")).toBe(true);
  expect(isConfiguredNiceJobsRailwayAdminEmail("other@example.invalid")).toBe(false);
  expect(isConfiguredNiceJobsRailwayAdminEmail(null)).toBe(false);
  vi.stubEnv("NICEJOBS_RAILWAY_ADMIN_EMAIL", " Owner@Example.Invalid ");
  expect(configuredNiceJobsRailwayAdminEmail()).toBe("owner@example.invalid");
  expect(isConfiguredNiceJobsRailwayAdminEmail("owner@example.invalid")).toBe(true);
  expect(isConfiguredNiceJobsRailwayAdminEmail(defaultNiceJobsRailwayAdminEmail)).toBe(false);
});
