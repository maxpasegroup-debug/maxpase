import { describe, expect, it } from "vitest";
import { isPublicInHouseOpportunity } from "@server/services/nicejobs/in-house-opportunity";
import { submittedJobListing } from "@server/services/nicejobs/service";

describe("NICEJOBS in-house opportunity policy", () => {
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
