import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { monthlyRecognition } from "@server/services/nicejobs/monthly-incentive";
import { cumulativeAdmissionRule, cumulativeEntitlement } from "@server/services/nicejobs/monthly-incentive-rule";
import { applyCommand, demoLedger, derive, monthSummary } from "@demo/engine";
import { incentivePolicy } from "@demo/policy";
import { seedScenario } from "@demo/scenarios";

const wholeRupees = [8000,16000,24000,36000,50000,60000,70000,80000,90000,100000];
const rule = cumulativeAdmissionRule.parse({
  type:"MONTHLY_CUMULATIVE", timezone:"Asia/Kolkata", sharedJobVersionIds:["job-a","job-b"],
  totalsMinor:wholeRupees.map(rupees => String(rupees * 100))
});
const qualify = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/qualifying-admissions", () => ({ qualifyingAdmissions: qualify }));

function ledger(previous: number, valid: number, posted = true) {
  const versions = ["a","b"].map(id => ({id:"version-"+id, policyId:"policy-"+id, expiresAt:null,
    definition:JSON.stringify({rule}),policy:{jobVersionId:"job-"+id,divisionId:"division-"+id}}));
  const candidates = Array.from({length:previous}, (_,i) => ({id:"credit-"+i,admissionId:"admission-"+i,
    amountMinor:BigInt((wholeRupees[i] - (wholeRupees[i-1] ?? 0)) * 100),
    policyVersionId:"version-"+(i % 2 ? "b" : "a"),status:posted ? "POSTED" : "CALCULATED", ledger:null}));
  const db = {
    niceJobsIncentiveVersion:{findMany:vi.fn().mockResolvedValue(versions)},
    niceJobsIncentivePolicy:{update:vi.fn().mockResolvedValue({id:"policy-a"})},
    niceJobsIncentiveEarning:{findMany:vi.fn().mockResolvedValue(candidates)},
    niceJobsWalletAdjustment:{findMany:vi.fn().mockResolvedValue([])},
  };
  qualify.mockImplementation(async (_db: unknown, _where: unknown, _currency: string, record:(id:string)=>void) => {
    for (let i=0;i<valid;i++) record("admission-"+i);
    return valid;
  });
  const input = { stage:"calculate" as const, rule, versionId:"version-a",jobVersionId:"job-a",currency:"INR",companyId:"company",
    productId:"nicejobs",personId:"participant",admissionId:"admission-"+previous,verifiedAt:new Date("2026-11-30T20:00:00Z"),
    requireScope:vi.fn().mockResolvedValue(undefined) };
  return {db, input, run:(stage:"calculate"|"post"|"reconcile" = "calculate") => monthlyRecognition(db as unknown as Prisma.TransactionClient, {...input,stage})};
}

describe("published calendar-month admission incentive", () => {
  it("supports only the published table and records the incremental change", () => {
    let recognized=0n;
    for (const [index,total] of wholeRupees.entries()) {
      const result = cumulativeEntitlement(rule,index+1,recognized);
      expect(result.differenceMinor).toBe(BigInt(total)*100n-recognized);
      recognized += result.differenceMinor;
    }
    expect(cumulativeEntitlement(rule,11,recognized)).toMatchObject({uncovered:1,differenceMinor:0n,totalMinor:10000000n});
    expect(cumulativeEntitlement(rule,4,5000000n).differenceMinor).toBe(-1400000n);
    expect(cumulativeEntitlement(rule,0,0n).totalMinor).toBe(0n);
    expect(cumulativeAdmissionRule.safeParse({...rule,totalsMinor:["800","700"]}).success).toBe(false);
    expect(cumulativeAdmissionRule.safeParse({...rule,totalsMinor:["invalid"]}).success).toBe(false);
    expect(cumulativeAdmissionRule.safeParse({...rule,timezone:"+05:30"}).success).toBe(false);
  });
  it("locks a shared policy root and checks each division before aggregating a participant's assignments", async () => {
    const {run,input,db}=ledger(3,4);
    const result = await run();
    expect(result).toMatchObject({month:"2026-12",count:4,totalMinor:3600000n,priorMinor:2400000n,differenceMinor:1200000n});
    expect(input.requireScope.mock.calls.flat()).toEqual(["division-a","division-b"]);
    expect(db.niceJobsIncentivePolicy.update.mock.calls[0][0].where.id).toBe("policy-a");
    expect(db.niceJobsIncentiveEarning.findMany.mock.calls[0][0].where.assignment.profile).toEqual({companyId:"company",personId:"participant"});
    expect(result.period.gte.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(result.period.lt.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
  it("requires reciprocal published pooling rules and authorization in every scope", async () => {
    const {run,input,db}=ledger(0,1);
    input.requireScope.mockRejectedValueOnce(new Error("not authorized"));
    await expect(run()).rejects.toThrow("not authorized");
    expect(db.niceJobsIncentiveEarning.findMany).not.toHaveBeenCalled();
    db.niceJobsIncentiveVersion.findMany.mockResolvedValueOnce([]);
    await expect(run()).rejects.toThrow("matching");
    expect(db.niceJobsIncentivePolicy.update).not.toHaveBeenCalled();
  });
  it("carries recognized amounts through an explicitly published extension of the same table",async()=>{
    const {run,db}=ledger(1,2);
    const previous = { id:"old", admissionId:"admission-0", amountMinor:800000n, policyVersionId:"prior-version",
      policyVersion:{definition:JSON.stringify({rule:{...rule,totalsMinor:["800000"]}})}, status:"POSTED",ledger:null };
    db.niceJobsIncentiveEarning.findMany.mockResolvedValueOnce([previous]);
    expect((await run()).differenceMinor).toBe(800000n);
    db.niceJobsIncentiveEarning.findMany.mockResolvedValueOnce([{...previous,policyVersion:{
      definition:JSON.stringify({rule:{...rule,totalsMinor:["900000"]}})
    }}]);
    await expect(run()).rejects.toThrow("changed mid-cycle");
  });
  it("rechecks posting against actual posted money and prices a reversal only once",async()=>{
    const {run,db} = ledger(5,4);
    const correction = await run("reconcile");
    expect(correction.differenceMinor).toBe(-1400000n);
    expect(db.niceJobsIncentiveEarning.findMany.mock.calls[0][0].where.status).toBe("POSTED");
    db.niceJobsWalletAdjustment.findMany.mockResolvedValue([{status:"POSTED",ledger:{amountMinor:-1400000n}}]);
    expect((await run("reconcile")).differenceMinor).toBe(0n);
    await run("post");
    expect(db.niceJobsIncentiveEarning.findMany.mock.calls.at(-1)![0].where.status).toBe("POSTED");
  });
  it("keeps local corrections dated, idempotent, and scoped to published roles",()=>{
    const original=seedScenario("target-achieved");
    const last=original.admissions.at(-1)!;
    const rolled=applyCommand(original,{type:"start-month",month:"2026-12"});
    const correction={type:"reverse-admission",admissionId:last.id,reason:"Eligibility evidence was withdrawn"} as const;
    const fixed=applyCommand(rolled,correction);
    expect(monthSummary(fixed,"2026-11").earned).toBe(50000);
    expect(monthSummary(fixed,"2026-12")).toMatchObject({earned:-14000,verifiedAdmissions:0});
    expect(applyCommand(fixed,correction)).toBe(fixed);
    expect(demoLedger(fixed).map(e=>e.amount)).toEqual([8000,8000,8000,12000,14000,-14000]);
    expect(derive(fixed).levels[2].status).toBe("Completed");
    original.cycles[0].policy={...incentivePolicy,aggregation:"PER_OPPORTUNITY"};
    expect(monthSummary(original).earned).toBe(40000);
  });
});
