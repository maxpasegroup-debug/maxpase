import { describe, expect, it, vi } from "vitest";
import { admissionEstimate } from "@server/services/nicejobs/initial-earning-plan";
import { admissionAmount, type MarginalRule } from "@server/services/nicejobs/marginal-milestone";
import { sendOfferEmail } from "@server/services/nicejobs/offer-email";
import { companyEvent } from "@server/services/nicejobs/source-events";
import { journeyProfile } from "@server/services/nicejobs/journey-profile";

import { candidateDisclosure } from "@server/services/nicejobs/applications";
import { pbaProposal, pbaStartingProposal } from "@server/services/nicejobs/pba-proposal";

describe("participant journey", () => {
  it("keeps the Director’s editable proposal out of participant disclosures", () => {
    expect(pbaProposal.safeParse(pbaStartingProposal).success).toBe(true);
    expect(candidateDisclosure(JSON.stringify({ schemaVersion: 1, pbaProposal: pbaStartingProposal }))).toBeNull();
  });
  it.each(["FLOOR", "CEILING", "HALF_UP"] as const)("matches individual admission credits with %s rounding across tiers", rounding => {
    const rule: MarginalRule = { type: "MARGINAL_MILESTONE", baseRateMinor: "53", milestoneSize: 3, increment: { kind: "PERCENT", percent: 7 }, maxTier: 160 };
    const goal = 5432;
    let count = 0, total = 0n;
    while (total < BigInt(goal) * 100n) total += BigInt(admissionAmount(rule, ++count, rounding));
    expect(admissionEstimate(goal, { rule, currency: "INR", rounding })).toEqual({ admissions: count, estimateMinor: total.toString() });
  });
  it("includes milestone bonuses and withholds unsupported and unattainable estimates", () => {
    const rule = { type: "ADMISSION_BONUS" as const, perAdmissionMinor: "10000", milestoneEvery: 5, milestoneBonusMinor: "2500" };
    expect(admissionEstimate(525, { rule, currency: "INR", rounding: "FLOOR" })).toEqual({ admissions: 5, estimateMinor: "52500" });
    expect(admissionEstimate(525, { rule, currency: "USD", rounding: "FLOOR" })).toBeNull();
    expect(admissionEstimate(Number.MAX_SAFE_INTEGER, { rule, currency: "INR", rounding: "FLOOR" })).toBeNull();
  });
  it("uses a distinct provider key and attaches the PDF for an accepted copy", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "fixture" }));
    const reference = "c679d2f0-6d32-4461-83af-31dadefc732c";
    await sendOfferEmail({ reference, recipient: "participant@example.invalid", accepted: true, html: "test", pdf: Buffer.from("%PDF-test") },
      { NODE_ENV: "test", RESEND_API_KEY: "fixture", NICEJOBS_AUTH_FROM: "sender@example.invalid" }, send);
    const request = send.mock.calls[0][1]!;
    expect(new Headers(request.headers).get("Idempotency-Key")).toBe("nicejobs-offer-accepted/" + reference);
    expect(JSON.parse(String(request.body)).attachments[0]).toEqual({ filename: "NICEJOBS-offer-" + reference + ".pdf", content: Buffer.from("%PDF-test").toString("base64") });
  });
  it("requires an external reference for independently verifiable enquiries", () => {
    const event = { eventId: "event", opportunityId: "role", companyId: "company", type: "ENQUIRY_CONFIRMED", occurredAt: new Date().toISOString() };
    expect(companyEvent.safeParse(event).success).toBe(false);
    expect(companyEvent.safeParse({ ...event, externalApplicationId: "enquiry-123" }).success).toBe(true);
  });
  it("keeps older and incomplete profiles readable", () => {
    expect(journeyProfile("{}")).toEqual({ applicant: null, preferences: null, plan: null });
  });
});
