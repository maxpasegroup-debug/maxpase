import { describe, expect, it } from "vitest";
import { adminApplicationAction, type AdminApplicationFacts } from "@server/services/nicejobs/admin-application-action";
import { applicationStates } from "@server/services/nicejobs/application-configuration";

const now = new Date("2027-01-05T12:00:00Z");
const tomorrow = new Date("2027-01-06T12:00:00Z");
const action = (status: string, facts: AdminApplicationFacts = {}) =>
  adminApplicationAction({ status, eligibilityStatus: "PENDING", screeningStatus: "PENDING" }, facts, now);

describe("next action on an admin application", () => {
  it("identifies an owner or a recorded outcome for every stage", () => {
    for (const stage of applicationStates) {
      expect(action(stage).instruction).not.toContain("Check the application history for the latest decision");
    }
    expect(action("REJECTED").owner).toBeNull();
    expect(action("REJECTED", { appealPending: true }).owner).toBe("Independent reviewer");
    expect(action("OFFER_ACCEPTED").owner).toBeNull();
  });

  it("assigns a response only for an issued or viewed offer with an open response window", () => {
    for (const status of ["ISSUED", "VIEWED"]) {
      expect(action("OFFER", { offer: { status, expiresAt: tomorrow } }).owner).toBe("Participant");
      expect(action("OFFER", { offer: { status, expiresAt: null } }).owner).toBe("Participant");
      expect(action("OFFER", { offer: { status, expiresAt: now } }).owner).toBe("Hiring team");
      expect(action("OFFER", { offer: { status, expiresAt: now }, match: {} }).owner).toBe("NiceJobs");
    }
    for (const status of ["DRAFT", "READY", "ACCEPTED", "DECLINED", "WITHDRAWN", "EXPIRED"]) {
      expect(action("OFFER", { offer: { status, expiresAt: null } }).owner).not.toBe("Participant");
    }
    expect(action("OFFER", { offer: null }).owner).toBe("Hiring team");
    expect(action("OFFER").owner).toBe("Hiring team");
  });

  it("distinguishes interview scheduling, attendance, and outstanding evaluations", () => {
    expect(action("SHORTLISTED", { interviewRequired: true }).owner).toBe("Interview coordinator");
    expect(action("SHORTLISTED", { interviewRequired: false }).owner).toBe("Management reviewer");
    expect(action("INTERVIEW", { interview: { status: "RESCHEDULE_REQUESTED", scheduledAt: tomorrow } }).instruction).toContain("new interview time");
    expect(action("INTERVIEW", { interview: { status: "SCHEDULED", scheduledAt: tomorrow } }).owner).toBe("Participant and interviewers");
    expect(action("INTERVIEW", { interview: { status: "SCHEDULED", scheduledAt: now } }).owner).toBe("Interview team");
    expect(action("INTERVIEW", { interview: { status: "COMPLETED", scheduledAt: now } }).owner).toBe("Interviewers");
  });

  it("points a pending request to the approver and a completed decision back to the reviewer", () => {
    expect(action("MANAGEMENT_REVIEW", { reviewRequested: true }).owner).toBe("Management approver");
    expect(action("MANAGEMENT_REVIEW", { reviewRequested: true, reviewStatus: "SUBMITTED", approvers: ["Sam Li"] }).owner).toBe("Sam Li");
    expect(action("MANAGEMENT_REVIEW", { reviewRequested: true, reviewStatus: "EXPIRED" }).owner).toBe("Management reviewer");
    expect(action("MANAGEMENT_REVIEW", { reviewRequested: true, reviewNeedsMore: true }).owner).toBe("Management reviewer");
    expect(action("MANAGEMENT_REVIEW", { reviewRequested: true, reviewStatus: "APPROVED" }).instruction).toContain("Release");
    expect(action("APPROVED", { offer: { status: "READY", expiresAt: null } }).owner).toBe("Offer issuer");
  });
});
