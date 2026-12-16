import { describe, expect, it } from "vitest";
import { isPublicInHouseOpportunity } from "@server/services/nicejobs/in-house-opportunity";
import { configuration } from "@server/services/nicejobs/input";
import { submittedJobListing } from "@server/services/nicejobs/service";

describe("NICEJOBS in-house opportunity policy", () => {
  it("reads saved completion incentives alongside roles without an incentive amount", () => {
    const role = { id: "07183f9d-98c6-4b22-b599-7de649388e32", title: "Advisor", incentive: "Per task", slots: 1 };
    const otherRole = { ...role, id: "382fb279-9790-4011-9272-cbae57ad5716" };
    const saved = (amount: string) => ({
      schemaVersion: 1, posting: { workArrangement: "REMOTE", location: "", eligibility: "", compensation: "", incentives: "",
        roles: [{ ...role, completionIncentiveINR: amount }, otherRole] },
    });
    for (const amount of ["24", "24.50", "0"]) {
      expect(configuration.parse(saved(amount)).posting?.roles).toEqual(saved(amount).posting.roles);
    }
    expect(configuration.safeParse(saved("-24")).success).toBe(false);
    expect(configuration.safeParse(saved("24.001")).success).toBe(false);
  });

  it("allows configured in-house roles and excludes external or unconfirmed opportunities", () => {
    expect(isPublicInHouseOpportunity("PERFORMANCE_BASED")).toBe(true);
    expect(isPublicInHouseOpportunity("PART_TIME_INCENTIVE")).toBe(true);
    expect(isPublicInHouseOpportunity("INDEPENDENT_PARTNER")).toBe(false);
    expect(isPublicInHouseOpportunity("NOT_CONFIRMED")).toBe(false);
    expect(isPublicInHouseOpportunity("UNKNOWN")).toBe(false);
  });

  it("cleans edited listing copy and requires a title with visible text", () => {
    expect(submittedJobListing({ title: "<b>Designer</b>", description: "<p>Draw</p><p>Review</p>" }))
      .toEqual({ title: "Designer", description: "Draw\nReview" });
    expect(() => submittedJobListing({ title: "<b></b>", description: null })).toThrow();
    expect(submittedJobListing({ title: "Designer", description: null }).description).toBeNull();
  });

  it("preserves stored listing text during configuration-only updates", () => {
    const stored = { title: "Teach <b>", description: "Explain <em> and <strong> tags" };
    expect(submittedJobListing(stored, stored)).toEqual(stored);
    expect(submittedJobListing({ ...stored, title: "<b>Teacher</b>" }, stored)).toEqual({ ...stored, title: "Teacher" });
  });
});
