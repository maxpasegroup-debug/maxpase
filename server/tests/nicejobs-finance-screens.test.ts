import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { FinanceWorkspace } from "@server/views/app/nicejobs/finance-workspace";

const reads = vi.hoisted(() => ({ list:vi.fn(),wallet:vi.fn(),records:vi.fn(),explanation:vi.fn(),statementDetail:vi.fn(),options:vi.fn() }));
vi.mock("@server/services/nicejobs/finance", () => ({ financeService:reads }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction:vi.fn() }));
vi.mock("next/navigation", async real => ({ ...await real<typeof import("next/navigation")>(),useRouter:()=>({refresh:vi.fn()}) }));

const instant = new Date("2026-12-01T00:00:00Z");
const end = new Date("2027-01-01T00:00:00Z");
const summary = {id:"w1",assignmentId:"worker1",employee:"Test worker",division:"Operations",currency:"KWD",status:"OPEN",postedMinor:"5000",availableMinor:"4500",reservedMinor:"500",approvedMinor:"1000",pendingMinor:"1500",reservedForPayoutMinor:"2000",paidMinor:"9007199254740993"};
const transaction = {id:"ledger1",earningId:"earning1",type:"CREDIT",status:"POSTED",amountMinor:"1250",currency:"KWD",description:"Verified enrolment",createdAt:instant};
const wallet = {...summary,transferredMinor:summary.paidMinor,ledger:[transaction],nextCursor:"ledger2"};
const incentive = {id:"earning1",revision:3,policy:"Outreach incentive",policyVersion:2,assignmentId:"worker1",admissionId:"admission1",periodStart:instant,periodEnd:end,metric:"Admissions",source:"ADMISSION_AND_PAYMENT",actual:"2",threshold:"1",target:{min:0,max:3},
  rule:{type:"MARGINAL_MILESTONE",baseRateMinor:"200",milestoneSize:2,increment:{kind:"PERCENT",percent:5},maxTier:3},rounding:"HALF_UP",status:"POSTED",eligibility:"ELIGIBLE",amountMinor:"1250",currency:"KWD",evidence:[{type:"NiceJobsAdmission",id:"admission1"}],evidenceCount:3,sampled:true,calculatedAt:instant.toISOString(),calculation:"Verified admissions for this period."};
const statement = {id:"stmt1",status:"APPROVED",approvedAt:instant,periodStart:instant,periodEnd:end,amountMinor:"1250",currency:"KWD",payoutStatus:"PROVIDER_NOT_CONFIGURED",transferredMinor:null,deductions:"NOT_CONFIGURED",
  lines:Array.from({length:24},(_,i)=>({id:"l"+i,ledgerId:"entry-"+(i+1),type:"CREDIT",description:"Activity "+(i+1),amountMinor:"50"}))};
const intent = {id:"intent1",name:"Payout intent",status:"PROVIDER_NOT_CONFIGURED",amountMinor:"1250",currency:"KWD",walletId:"w1",statementId:"stmt1",detail:"Awaiting verified transfer evidence.",capabilities:["reconcile"]};
const receipt = {...intent,id:"intent2",statementId:"stmt2",name:"Verified payment",status:"PAID",detail:"Payment verified on 2026-12-02"};
const options = {assignments:[],wallets:[],policies:[],templates:[],divisions:[{id:"division",name:"Operations"}],capabilities:{division:["calculate","wallet.adjust"]}};
const adminViews = ["performance","finance-policies","finance-payouts","finance-statements","finance-wallets","finance-incentives"];
async function screen(view:string, changes:Record<string,string>={}, views=adminViews) {
  const admin = view.startsWith("finance-");
  return renderToStaticMarkup(await FinanceWorkspace({userId:"viewer",base:admin?"/sites/jobs/admin":"/sites/jobs/gateway",realm:"jobs",adminViews:admin?views:undefined,
    query:{view,companyId:"org",...(admin && {control:"boss"}),...changes}}));
}
describe("wallet, incentive detail, statement and payout screens",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    reads.list.mockResolvedValue({records:[summary],nextCursor:"next-wallet"});
    reads.wallet.mockResolvedValue(wallet);reads.explanation.mockResolvedValue(incentive);reads.statementDetail.mockResolvedValue(statement);
    reads.records.mockResolvedValue({records:[intent,receipt],nextCursor:"next-record",incentiveTotals:[]});reads.options.mockResolvedValue(options);
  });
  it("distinguishes empty settlement periods, filtered results and later pages", async () => {
    reads.records.mockResolvedValue({records: [], nextCursor: null, incentiveTotals: []});
    expect(await screen("finance-settlements")).toContain("No settlement periods yet");
    expect(await screen("finance-settlements", {search:"Sample"})).toContain("No matching records");
    const later = await screen("finance-settlements", {divisionId:"division", cursor:"last"});
    expect(later).toContain("No more records");
    expect(later).toContain('href="/sites/jobs/admin?view=finance-settlements&amp;companyId=org&amp;divisionId=division">First page');
  });
  it("shows the policy library with scoped filters and a separate creation action", async () => {
    reads.records.mockResolvedValue({records: [], nextCursor: null, incentiveTotals: []});
    reads.options.mockResolvedValue({...options, capabilities:{division:["policy.manage"]}});
    const html = await screen("finance-policies");
    expect(html).toContain("<h1>Incentive rules</h1>");
    expect(html).toContain("No incentive policies yet");
    expect(html).toContain("compose=policy");
    expect(html).not.toContain("Save draft policy");
    expect(html).not.toContain('aria-label="Financial workspace"');
    const filtered = await screen("finance-policies", {divisionId:"division", search:"referral"});
    expect(filtered).toContain("No matching policies");
    expect(filtered).toContain("Filters applied");
    expect(filtered).toMatch(/href="[^"]*view=finance-policies&amp;companyId=org"[^>]*>Clear filters/);
  });
  it("gates policy creation and shows the framework prerequisite when needed", async () => {
    expect(await screen("finance-policies", {compose:"policy"})).not.toContain("Create incentive policy");
    reads.options.mockResolvedValue({...options, frameworks:[], capabilities:{division:["policy.manage"]}});
    const empty = await screen("finance-policies", {compose:"policy"});
    expect(empty).toContain("A published performance framework is required");
    expect(empty).toContain("view=performance-frameworks");
    expect(empty).not.toContain("Save draft policy");
    reads.options.mockResolvedValue({...options, frameworks:[{id:"f1",name:"Published framework",divisionId:"division",metrics:[]}], points:[], capabilities:{division:["policy.manage"]}});
    const editor = await screen("finance-policies", {compose:"policy", status:"DRAFT"});
    expect(editor).toContain("Save draft policy");
    expect(editor).toContain("Back to incentive rules");
    expect(editor).toContain("status=DRAFT");
    expect(editor).not.toContain("Policy library");
  });
  it("shows a scoped wallet directory and distinguishes filtered results from unopened wallets", async () => {
    const populated = await screen("finance-wallets",{search:"Test",divisionId:"division"});
    expect(populated).toContain("Participant wallet balances");
    expect(populated).toContain("View amounts");
    expect(populated).toContain("walletId=w1");
    expect(populated).toContain("cursor=next-wallet");
    reads.list.mockResolvedValue({records:[],nextCursor:null});
    expect(await screen("finance-wallets",{search:"missing"})).toContain("No matching wallets");
    const empty = await screen("finance-wallets");
    expect(empty).toContain("No wallets yet");
    expect(empty).not.toContain("Participant wallet balances");
  });
  it("leads each wallet with available funds and preserves three-decimal and large paid amounts",async()=>{
    const html=await screen("worker-wallet",{search:"Test worker",cursor:"wallet-page"});
    expect(html).toContain("KWD 4.500");expect(html).toContain("KWD 9007199254740.993");
    expect(html.indexOf("View transactions")).toBeLessThan(html.indexOf("Reserved for review"));
    const firstPage = await screen("worker-wallet");
    expect(firstPage.indexOf("Available posted funds")).toBeLessThan(firstPage.indexOf("Find financial records"));
    expect(html).toContain("Approved, awaiting posting");expect(html).toContain("Reserved for payout");
    expect(html).toContain("fromRecords=");expect(reads.list.mock.calls[0][1]).toMatchObject({management:false,search:"Test worker",after:"wallet-page"});
  });
  it("keeps wallet filter and cursor context when opening a transaction or its source",async()=>{
    const html=await screen("worker-wallet",{walletId:"w1",month:"2026-12",ledgerType:"CREDIT",cursor:"after",search:"Verified"});
    expect(reads.wallet.mock.calls[0]).toEqual(["viewer","w1",expect.objectContaining({management:false,month:"2026-12",ledgerType:"CREDIT",after:"after",search:"Verified"})]);
    expect(html).toContain("Transaction history");expect(html).toContain("Incentive source");expect(html).toContain("entryId=ledger1");
    const back=await screen("worker-incentive-detail",{earningId:"earning1",fromRecords:"view=worker-wallet&companyId=org&walletId=w1&month=2026-12&cursor=after"});
    expect(back).toMatch(/href="[^"]*walletId=w1[^"]*cursor=after"/);expect(back).toContain("Back to wallet transactions");
  });
  it("shows the agreed role bonus and replaces the award form with its status after submission", async () => {
    const jobBonus = { title: "Induction advisor", amountINR: "12.50", condition: "Finish induction",
      policies: [{ id: "policy", name: "Advisor payments" }] };
    reads.wallet.mockResolvedValue({ ...wallet, currency: "INR", canAdjust: true, jobBonus });
    const available = await screen("finance-wallets", { walletId: "w1" });
    expect(available).toContain("Request bonus approval");
    expect(available).toContain("₹12.50 · Finish induction");
    expect(available).toContain("How did the participant earn this bonus?");
    reads.wallet.mockResolvedValue({ ...wallet, jobBonus: { ...jobBonus, status: "UNDER_REVIEW", policies: [] } });
    const pending = await screen("finance-wallets", { walletId: "w1" });
    expect(pending).toContain("under review");
    expect(pending).toContain("View in Corrections");
    expect(pending).not.toContain("Request bonus approval");
    expect(await screen("worker-wallet", { walletId: "w1" })).not.toContain("Request bonus approval");
  });
  it("distinguishes missing wallets from filtered results and handles role-specific denied reads",async()=>{
    reads.list.mockResolvedValue({records:[],nextCursor:null});expect(await screen("worker-wallet")).toContain("No wallet available");
    expect(await screen("worker-wallet",{search:"unknown"})).toContain("No matching wallets");
    reads.records.mockRejectedValue(new AccessError("private resource"));
    const html=await screen("finance-payouts");expect(html).toContain("Financial records unavailable");expect(html).toContain("Back to admin overview");expect(html).not.toContain("private resource");
  });
  it("renders configured marginal increments, bounded evidence and the worker source admission",async()=>{
    reads.explanation.mockResolvedValue({...incentive,periodEnd:new Date(instant.getTime()+1)});
    const html=await screen("worker-incentive-detail",{earningId:"earning1"});
    expect(html).toContain("00:00:00.001 UTC");
    expect(html).toContain("Target minimum");expect(html).toContain("5%");expect(html).not.toContain("[object Object]");expect(html).toContain("KWD 0.200");expect(html).toContain("Sample shown");expect(html).toContain("admissionId=admission1");
    expect(reads.explanation).toHaveBeenCalledWith("viewer","earning1",undefined,true);
  });
  it("keeps the monthly pricing and reconciliation actions behind the existing grants and statuses",async()=>{
    const monthly={...incentive,rule:{type:"MONTHLY_CUMULATIVE",timezone:"Asia/Kolkata",sharedJobVersionIds:[],totalsMinor:["100","200"]}};
    reads.explanation.mockResolvedValue(monthly);
    expect(await screen("finance-incentive-detail",{earningId:"earning1"})).toContain("Recalculate monthly entitlement");
    expect(reads.explanation).toHaveBeenCalledWith("viewer","earning1",undefined,false);
    reads.explanation.mockResolvedValue({...monthly,status:"CALCULATED"});
    expect(await screen("finance-incentive-detail",{earningId:"earning1"})).toContain("Reprice against posted balance");
    reads.options.mockResolvedValue({...options,capabilities:{}});
    expect(await screen("finance-incentive-detail",{earningId:"earning1"})).not.toContain("Reprice against posted balance");
    reads.explanation.mockResolvedValue({...incentive,eligibility:"NO_PAYABLE_RESULT",amountMinor:null});
    expect(await screen("worker-incentive-detail",{earningId:"earning1"})).toContain("No payable amount");
  });
  it("opens task-backed earnings evidence within the authorized admin workspace", async () => {
    reads.explanation.mockResolvedValue({ ...incentive, admissionId: null, evidence: [{ type: "TASK", id: "task1" }],
      taskSource: { snapshotId: "report1", metricKey: "COMPLETIONS" } });
    const query = { earningId: "earning1", divisionId: "division" };
    const html = await screen("finance-incentive-detail", query);
    expect(html).toContain("View completed task");
    expect(html).toContain("view=performance-evidence&amp;companyId=org&amp;divisionId=division&amp;snapshotId=report1&amp;metricKey=COMPLETIONS&amp;evidenceType=TASK&amp;evidenceId=task1");
    expect(await screen("finance-incentive-detail", query, ["finance-incentives"])).not.toContain("view=performance-evidence");
    expect(await screen("worker-incentive-detail", query)).not.toContain("view=performance-evidence");
  });
  it("preserves statement totals and export while paging and searching the immutable ledger",async()=>{
    const html=await screen("worker-statement",{statementId:"stmt1",linePage:"2"});
    expect(html).toContain("Page 2 of 2");expect(html).toContain("Activity 24");expect(html).not.toContain(">Activity 1<");
    expect(html).toContain("Download statement (CSV)");expect(html).toContain("KWD 1.250");expect(html).toContain("Awaiting transfer evidence");
    expect(reads.statementDetail).toHaveBeenCalledWith("viewer","stmt1",undefined,true);
    const filtered=await screen("finance-statement",{statementId:"stmt1",lineSearch:"entry-23"});
    expect(filtered).toContain("Activity 23");expect(filtered).not.toContain("Activity 22");
    expect(reads.statementDetail).toHaveBeenCalledWith("viewer","stmt1",undefined,false);
    expect(await screen("worker-statement",{statementId:"stmt1",lineSearch:"unknown"})).toContain("No matching entries");
  });
  it("keeps verification on pending staff rows with reconcile permission and shows the recorded payment date",async()=>{
    const staff=await screen("finance-payouts",{financeAttention:"pending",divisionId:"division",opportunity:"JOB-001"});
    expect(staff).toContain("Live finance queue");expect(staff).toContain("Payment verified on 2026-12-02");
    expect(staff.match(/name="transferReference"/g)).toHaveLength(1);
    expect(staff).toContain("financeAttention=pending");expect(staff).toContain("opportunity=JOB-001");
    expect(reads.records.mock.calls[0][2]).toMatchObject({management:true,financeAttention:"pending",opportunity:"JOB-001",divisionId:"division"});
    const worker=await screen("worker-payouts");expect(worker).not.toContain('name="transferReference"');expect(worker).toContain("View statement");
    reads.records.mockResolvedValue({records:[{...intent,capabilities:[]}],nextCursor:null,incentiveTotals:[]});
    expect(await screen("finance-payouts")).not.toContain('name="transferReference"');
  });
  it("retains the dated payout filter on pagination and handles missing detail IDs",async()=>{
    const html=await screen("finance-payouts",{approvedPayoutsAt:instant.toISOString(),search:"Test",status:"PAID"});
    expect(html).toContain("2026-12-01 00:00 UTC");expect(html).toContain("approvedPayoutsAt=2026-12-01T00%3A00%3A00.000Z");
    expect(await screen("worker-incentive-detail")).toContain("Choose an incentive");expect(await screen("worker-statement")).toContain("Choose a statement");
  });
});
