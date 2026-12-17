import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatOverviewMoney, readTodayPipeline, readAdmissionTracker, readMonthlyEarnings, readOwnedAdmission } from "@server/services/nicejobs/overview-progress";

const mocks = vi.hoisted(() => ({
  wallet: vi.fn(), ledger: vi.fn(), confirmedAdmissions: vi.fn(), admissions: vi.fn(), leadCount: vi.fn(), leads: vi.fn(),
  organizationIds: vi.fn(), requireAccess: vi.fn(), assignments:vi.fn(), admissionsList:vi.fn(), ownedAdmission:vi.fn()
}));
vi.mock("@server/models/read-transaction", () => ({
  readTransaction: (_client: unknown, read: (db: unknown) => unknown) => read({
    niceJobsWallet: { findFirst: mocks.wallet }, niceJobsWalletLedger: { aggregate: mocks.ledger, count: mocks.confirmedAdmissions },
    niceJobsLead: { count: mocks.leadCount, findMany: mocks.leads },niceJobsAssignment:{findMany:mocks.assignments},
    niceJobsLeadPolicy:{findMany:async()=>[]},niceJobsAdmission:{findMany:mocks.admissionsList,findFirst:mocks.ownedAdmission}
  })
}));
vi.mock("@server/services/nicejobs/qualifying-admissions", () => ({ qualifyingAdmissions: mocks.admissions }));
vi.mock("@server/services/nicejobs/employee", async importOriginal => {
  const original = await importOriginal<typeof import("@server/services/nicejobs/employee")>();
  return { ...original, employeeService: { internal: {
    boundary: async () => ({
      personId: "mine", company: { id: "company" }, product: { id: "jobs" }, timezone: "America/Los_Angeles", reportingTimezone: "Asia/Kolkata",
      ctx: { organizationIds: mocks.organizationIds, requireAccess: mocks.requireAccess, decide: async (_key:string, s:{organizationId:string}) => ({allowed:mocks.organizationIds().includes(s.organizationId)}) }
    }),
    active:async()=>{},
    own: async () => ({ id: "assignment", versionId: "job", divisionId: "division", version: { title: "Academic Advisor" } })
  } } };
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.organizationIds.mockReturnValue(["division"]);
  mocks.admissions.mockResolvedValue(2);
  mocks.confirmedAdmissions.mockResolvedValue(0);
  mocks.admissionsList.mockResolvedValue([]);mocks.assignments.mockResolvedValue([{id:"assignment",versionId:"job",divisionId:"division",version:{title:"Academic Advisor"}}]);
});

describe("overview participant records", () => {
  it("counts INR earnings within the participant’s saved planning month after a display timezone change and authorized assignments, excluding settlement transfers", async () => {
    mocks.wallet.mockResolvedValue({ id: "wallet" });
    mocks.ledger.mockResolvedValue({ _sum: { amountMinor: 2400050n } });
    mocks.confirmedAdmissions.mockResolvedValue(1);
    const data = await readMonthlyEarnings("user", "2026-12");
    const period = { gte: new Date("2026-11-30T18:30:00Z"), lt: new Date("2026-12-31T18:30:00Z") };
    const assignment = { profile: { personId: "mine", companyId: "company" }, version: { template: { productId: "jobs", companyId: "company" } }, divisionId: { in: ["division"] } };
    expect(mocks.ledger).toHaveBeenCalledWith({
      where: { wallet: { assignment, currency: "INR", createdAt: { lt: period.lt } }, currency: "INR", status: "POSTED", createdAt: period,
        type: { in: ["CREDIT", "ADJUSTMENT", "REVERSAL"] } }, _sum: { amountMinor: true }
    });
    expect(mocks.admissions).toHaveBeenCalledWith(expect.anything(), { companyId: "company", referral: { assignment }, verifiedAt: period });
    expect(mocks.confirmedAdmissions).toHaveBeenCalledWith({ where: {
      wallet: { assignment, currency: "INR", createdAt: { lt: period.lt } },
      type: "CREDIT", trackerParticipantId: { not: null }, createdAt: period,
      OR: [{ reversal: null }, { reversal: { createdAt: { gte: period.lt } } }]
    } });
    expect(data).toEqual({ earnedMinor: 2400050n, admissions: 3 });
    expect(formatOverviewMoney(data.earnedMinor!)).toBe("₹24,000.50");
  });

  it("distinguishes an unopened wallet from zero earnings, and rejects missing finance access before reading", async () => {
    mocks.wallet.mockResolvedValue(null);
    expect((await readMonthlyEarnings("user", "2026-11")).earnedMinor).toBeNull();
    expect(mocks.ledger).not.toHaveBeenCalled();
    mocks.organizationIds.mockReturnValue([]);
    await expect(readMonthlyEarnings("user", "2026-11")).rejects.toThrow("Financial records unavailable");
    expect(mocks.wallet).toHaveBeenCalledTimes(1);
  });

  it("scopes each admission detail to the active owner and runs the published eligibility rule for verified records only", async()=>{
    const row={id:"a1",externalAdmissionId:"crm-a1",externalApplicationId:null,status:"PENDING_VERIFICATION",recordedAt:new Date(),verifiedAt:null};
    mocks.ownedAdmission.mockResolvedValue(row);
    expect(await readOwnedAdmission("user","assignment","a1")).toMatchObject({verifiedEligible:false});
    expect(mocks.ownedAdmission).toHaveBeenCalledWith(expect.objectContaining({where:{id:"a1",companyId:"company",referral:{assignmentId:"assignment",companyId:"company",versionId:"job"}}}));
    expect(mocks.admissions).not.toHaveBeenCalled();
    mocks.ownedAdmission.mockResolvedValue({...row,status:"VERIFIED"});mocks.admissions.mockResolvedValue(1);
    expect(await readOwnedAdmission("user","assignment","a1")).toMatchObject({verifiedEligible:true});
    mocks.ownedAdmission.mockResolvedValue(null);
    await expect(readOwnedAdmission("user","assignment","hidden")).rejects.toThrow();
  });

  it.each([["completed", true], ["active", false]] as const)("applies the %s workflow filter, assignment, policy eligibility and cursor before paging leads", async (tab, terminal) => {
    mocks.leadCount.mockResolvedValueOnce(29).mockResolvedValueOnce(10).mockResolvedValueOnce(19);
    mocks.leads.mockResolvedValue(Array.from({ length: 16 }, (_, i) => ({ id: String(i) })));
    const page = await readAdmissionTracker("user", tab, "previous");
    expect(mocks.requireAccess).toHaveBeenCalledWith("nicejobs.lead.self.read", { organizationId: "division" });
    expect(mocks.leads).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ companyId: "company", currentWorkerAssignmentId: "assignment", divisionId: "division",
        policy: expect.objectContaining({ status: "ACTIVE", eligibility: { some: { versionId: "job" } } }),
        workflowInstance: { currentState: { terminal } }, id: { gt: "previous" } }), take: 16
    }));
    expect(page.counts).toEqual({ all: 29, active: 10, completed: 19 });
    expect(page.rows).toHaveLength(15);
    expect(page.next).toBe("14");
  });

  it("protects the lead counts as well as the contact rows when assignment access is denied", async () => {
    mocks.requireAccess.mockRejectedValue(new Error("Lead access denied"));
    await expect(readAdmissionTracker("user", "all")).rejects.toThrow("Lead access denied");
    expect(mocks.leadCount).not.toHaveBeenCalled();
    expect(mocks.leads).not.toHaveBeenCalled();
  });
  it("selects only the requested owned assignment and scopes its admission records and search", async()=>{
    const choices=["aira","nidus"].map(id=>({id,versionId:"job-"+id,divisionId:"division",version:{title:id}}));
    mocks.assignments.mockResolvedValue(choices);mocks.leads.mockResolvedValue([]);mocks.leadCount.mockResolvedValue(0);
    const result=await readAdmissionTracker("user","all",undefined,{opportunity:"nidus",search:"Meera",stage:"contacted"});
    expect(result.assignmentId).toBe("nidus");expect(result.assignments).toHaveLength(2);
    expect(mocks.assignments).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({profile:{companyId:"company",personId:"mine"}})}));
    expect(mocks.leads).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({currentWorkerAssignmentId:"nidus",OR:expect.any(Array),AND:expect.any(Array)})}));
    expect(mocks.admissionsList).toHaveBeenCalledWith(expect.objectContaining({where:{companyId:"company",referral:{assignmentId:"nidus",companyId:"company",versionId:"job-nidus"}}}));
    await expect(readAdmissionTracker("user","all",undefined,{opportunity:"another-worker"})).rejects.toThrow(/unavailable/);
    expect(mocks.leads).toHaveBeenCalledTimes(1);
  });

});


it("summarises only the participant’s readable active opportunity pipelines",async()=>{
  mocks.assignments.mockResolvedValue([
    {id:"mine",versionId:"advisor",divisionId:"division",version:{templateId:"aira",title:"Advisor"}},
    {id:"other-role",versionId:"mentor",divisionId:"another-division",version:{templateId:"nidus",title:"Mentor"}}
  ]);
  mocks.leadCount.mockResolvedValueOnce(2).mockResolvedValueOnce(5);
  expect(await readTodayPipeline("user")).toEqual({activeCount:2,pipeline:{open:2,total:5,roles:["Advisor"]}});
  for (const [query] of mocks.leadCount.mock.calls) {
    expect(query.where.OR).toHaveLength(1);
    expect(query.where.OR[0]).toMatchObject({companyId:"company",divisionId:"division",currentWorkerAssignmentId:"mine",policy:{eligibility:{some:{versionId:"advisor"}}}});
  }
});
