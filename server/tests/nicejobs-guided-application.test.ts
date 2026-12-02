import { describe, expect, it } from "vitest";
import { applicationConfiguration, guidedLaunchApplication, validateAnswers } from "@server/services/nicejobs/application-configuration";
import { submittedAnswers } from "@server/services/nicejobs/applications";

describe("Nice Jobs guided application configuration", () => {
  const form = applicationConfiguration.parse({ fields: [
    { key: "interest", label: "Interest", type: "TEXT", phase: "SHORT", required: true },
    { key: "experience", label: "Experience", type: "NUMBER", phase: "DETAILED", required: true }
  ] });

  it("requires only short answers for an orientation invitation and all answers for detailed submission", () => {
    expect(validateAnswers(form, { interest: "Interested" }, true, "SHORT")).toEqual({ interest: "Interested" });
    expect(() => validateAnswers(form, {}, true, "SHORT")).toThrow("Required: Interest");
    expect(() => validateAnswers(form, { interest: "Interested" }, true)).toThrow("Required: Experience");
    expect(validateAnswers(form, { interest: "Interested", experience: 2 }, true)).toEqual({ interest: "Interested", experience: 2 });
  });

  it("limits guided launch to the two intended codes with required orientation", () => {
    expect(guidedLaunchApplication("JOB-001", { preOfferRequired: true })).toBe(true);
    expect(guidedLaunchApplication("JOB-DCM", { preOfferRequired: true })).toBe(true);
    expect(guidedLaunchApplication("JOB-BAM", { preOfferRequired: true })).toBe(false);
    expect(guidedLaunchApplication("JOB-001", { preOfferRequired: false })).toBe(false);
  });

  it("rejects a short question that depends on an answer collected after orientation", () => {
    expect(applicationConfiguration.safeParse({ fields: [
      { key: "interest", label: "Interest", type: "TEXT", phase: "SHORT", when: { field: "experience", operator: "EQ", value: "yes" } },
      { key: "experience", label: "Experience", type: "TEXT", phase: "DETAILED" }
    ] }).success).toBe(false);
  });

  it("evaluates conditions and required answers using the submitted plain text", () => {
    const conditional = applicationConfiguration.parse({ fields: [
      { key: "interest", label: "Interest", type: "TEXT", phase: "SHORT", required: true },
      { key: "detail", label: "Detail", type: "TEXTAREA", required: true, when: { field: "interest", operator: "EQ", value: "Interested" } },
      { key: "example", label: "Example", type: "SELECT", options: ["<b>"] }
    ] });
    const short = { interest: "<b>Interested</b>", detail: "<i></i>" };
    expect(submittedAnswers(conditional, short, false)).toEqual({ interest: "Interested" });
    expect(submittedAnswers(conditional, short, true, "SHORT")).toEqual({ interest: "Interested" });
    expect(() => submittedAnswers(conditional, short, true)).toThrow("Required: Detail");
    expect(submittedAnswers(conditional, { ...short, detail: "<p>First</p><p>Second</p>", example: "<b>" }, true))
      .toEqual({ interest: "Interested", detail: "First\nSecond", example: "<b>" });
    expect(() => submittedAnswers(conditional, { interest: "Other", detail: "Details" }, false)).toThrow("Inactive conditional field");
    expect(() => submittedAnswers(conditional, { interest: "<b>" + "a".repeat(498) + "</b>" }, false)).toThrow("Check Interest");
  });

  it("preserves literal text when existing answers are resubmitted", () => {
    const literal = submittedAnswers(form, { interest: "<p>Examples use &lt;b&gt;</p>" }, false);
    expect(literal.interest).toBe("Examples use <b>");
    expect(submittedAnswers(form, { ...literal, experience: 2 }, true, "ALL", literal)).toEqual({ ...literal, experience: 2 });
  });
});
