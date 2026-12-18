import { afterEach, expect, it, vi } from "vitest";
import { configuredNiceJobsRailwayOwnerEmail, defaultNiceJobsRailwayOwnerEmail, isConfiguredNiceJobsRailwayOwnerEmail } from "@server/services/nicejobs/admin-account";

afterEach(() => vi.unstubAllEnvs());

it("designates the installation administrator by email with an environment override", () => {
  vi.stubEnv("NICEJOBS_RAILWAY_OWNER_EMAIL", undefined);
  expect(configuredNiceJobsRailwayOwnerEmail()).toBe(defaultNiceJobsRailwayOwnerEmail);
  expect(isConfiguredNiceJobsRailwayOwnerEmail(" NICEJOBS2025@gmail.com ")).toBe(true);
  expect(isConfiguredNiceJobsRailwayOwnerEmail("other@example.invalid")).toBe(false);
  expect(isConfiguredNiceJobsRailwayOwnerEmail(null)).toBe(false);
  vi.stubEnv("NICEJOBS_RAILWAY_OWNER_EMAIL", " Owner@Example.Invalid ");
  expect(configuredNiceJobsRailwayOwnerEmail()).toBe("owner@example.invalid");
  expect(isConfiguredNiceJobsRailwayOwnerEmail("owner@example.invalid")).toBe(true);
  expect(isConfiguredNiceJobsRailwayOwnerEmail(defaultNiceJobsRailwayOwnerEmail)).toBe(false);
});
