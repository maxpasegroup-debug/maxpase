import { financialRead } from "@server/services/nicejobs/finance-access";
import { describe, it, expect, vi } from "vitest";
import { verifiedNetPayment } from "@server/services/nicejobs/qualifying-admissions";
import { readTargetCycles, targetForCycle, planCalendarMonth, planTimezone } from "@server/services/nicejobs/monthly-target-history";
const receipt = {eventType:"PAYMENT_RECEIVED",amountMinor:50_000n,currency:"INR",externalTransactionId:"payment-1"};
describe("NICEJOBS accounting evidence",()=>{
  it("nets partial refunds and excludes incomplete, duplicate, cancelled and wrong-currency evidence",()=>{
    const refund={...receipt,eventType:"PAYMENT_REFUNDED",amountMinor:10_000n};
    expect(verifiedNetPayment([receipt,refund],"INR")).toBe(40_000n);
    for (const invalid of [
      {...refund,eventType:"ADMISSION_CANCELLED"}, {...receipt,currency:"USD"}, {...receipt,externalTransactionId:null},
      {...receipt,amountMinor:0n}, {...receipt,eventType:"PENDING_PAYMENT"}, receipt
    ]) expect(verifiedNetPayment([receipt,invalid],"INR")).toBeNull();
  });
  it("enforces financial-record ownership on participant detail routes even for dual-role staff",async()=>{
    const assignment={id:"assign",divisionId:"division",division:{parentId:"company"},profile:{personId:"owner",companyId:"company"},
      version:{template:{companyId:"company",productId:"product"}}};
    const db={niceJobsWallet:{findUnique:async()=>({assignment})},product:{findFirst:async()=>({id:"product"})},
      organization:{findFirst:async()=>({id:"company"})}} as unknown as Parameters<typeof financialRead>[0];
    const check=vi.fn().mockResolvedValue(undefined);
    const ctx={user:{personId:"other"},requireAccess:check} as unknown as Parameters<typeof financialRead>[1];
    await expect(financialRead(db,ctx,"NICE_JOBS_WALLET","wallet",true)).rejects.toThrow("unavailable for this participant");
    expect(check).not.toHaveBeenCalled();
    const own={...ctx,user:{personId:"owner"}} as Parameters<typeof financialRead>[1];
    await financialRead(db,own,"NICE_JOBS_WALLET","wallet",true);
    expect(check).toHaveBeenCalledWith("nicejobs.finance.self.read",expect.objectContaining({personId:"owner"}));
  });
  it("retains the earlier target when scheduling another and renews in the saved timezone",()=>{
    const history=readTargetCycles([{month:"2026-12",target:50_000},{month:"2026-11",target:40_000},{month:"bad",target:1}]);
    expect(targetForCycle(history,"2026-11")).toBe(40_000);
    expect(targetForCycle(history,"2027-01")).toBe(50_000);
    expect(targetForCycle(history,"2026-10")).toBeNull();
    expect(planCalendarMonth(new Date("2026-11-30T19:00:00Z"),"Asia/Kolkata")).toBe("2026-12");
    expect(planTimezone('{"niceJobsPlanTimezone":"Asia/Kolkata"}',"America/New_York")).toBe("Asia/Kolkata");
    expect(planTimezone({niceJobsPlanTimezone:"INVALID"},"UTC")).toBe("UTC");
  });
});
