import { beforeEach, describe, expect, it, vi } from "vitest";
import { practiceGuides, practiceSelection, readPracticeEnrollments } from "@server/services/nicejobs/participant-practice";

const list = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/onboarding", async importOriginal => {
  const actual = await importOriginal<typeof import("@server/services/nicejobs/onboarding")>();
  return { ...actual, onboardingService: { ...actual.onboardingService, list } };
});
const aira = { reference: "aira-own", opportunityCode: "JOB-001", status: "READY" };
const nidus = { reference: "nidus-own", opportunityCode: "JOB-DCM", status: "TRAINING" };

describe("participant practice room", () => {
  beforeEach(() => { list.mockReset(); });
  it("uses the general script without enrollment and ignores cancelled or unauthorized topics", async () => {
    const access = await readPracticeEnrollments("participant", false, "someone-else");
    expect(list).not.toHaveBeenCalled();
    expect(practiceSelection(access.enrollments, "aira").selected).toBe("communication");
    expect(practiceSelection([{ ...aira, status: "CANCELLED" }, nidus], "aira").selected).toBe("communication");
    expect(practiceSelection([aira, nidus], "aira", "someone-else").reference).toBeUndefined();
  });
  it("selects the assigned conversation and preserves the Mentor's authorized application context", () => {
    expect(practiceSelection([aira]).selected).toBe("aira");
    expect(practiceSelection([nidus]).selected).toBe("nidus");
    expect(practiceGuides.nidus.turns.some(turn => turn.question.includes("parent"))).toBe(true);
    const both = [aira, nidus];
    expect(practiceSelection(both, undefined, nidus.reference)).toEqual({options:["aira","nidus"],selected:"nidus",reference:nidus.reference});
    expect(practiceSelection(both, "communication").selected).toBe("communication");
    expect(practiceSelection(both, "aira", nidus.reference).selected).toBe("communication");
  });
  it("looks beyond the first page using only the participant’s non-cancelled enrollment filters", async () => {
    const older = { ...nidus, reference: "older-nidus" };
    list.mockImplementation(async (_user, _own, q) => q.limit === 6 ? {records:[aira],nextCursor:"more"} :
      {records:q.reference === older.reference ? [older] : q.roleCode === nidus.opportunityCode ? [nidus] : [], nextCursor:null});
    const data = await readPracticeEnrollments("participant", true, older.reference);
    expect(data.unavailable).toBe(false);
    for(const [owner, own, filter] of list.mock.calls) {
      expect(owner).toBe("participant"); expect(own).toBe(true); expect(filter.omitCancelled).toBe(true);
    }
    expect(practiceSelection(data.enrollments, undefined, older.reference).selected).toBe("nidus");
  });
});
