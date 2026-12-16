import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessError } from "@server/services/authorization/engine";
import { PerformanceWorkspace } from "@server/views/app/nicejobs/performance-workspace";

const reads = vi.hoisted(()=>({list:vi.fn(),options:vi.fn(),pips:vi.fn(),detail:vi.fn(),pipDetail:vi.fn(),evidence:vi.fn(),evidenceOptions:vi.fn()}));
vi.mock("@server/services/nicejobs/performance",()=>({performanceService:reads}));
vi.mock("@server/view-actions/ssr-function",()=>({applicationAction:vi.fn()}));
vi.mock("next/navigation",async real=>({...await real<typeof import("next/navigation")>(),useRouter:()=>({refresh:vi.fn()})}));

const start = new Date("2026-11-01T00:00:00Z"), end = new Date("2026-12-01T00:00:00Z");
const framework = {id:"version1",number:2,status:"PUBLISHED",definition:{name:"Work quality",timezone:"UTC",period:"MONTHLY"}};
const options = {frameworks:[framework],workers:[],jobs:[],divisions:[]};
const choice = {name:"Review intake",type:"TASK",id:"task1"};
const choices = {choices:[choice],managers:[{id:"manager1",name:"Team manager"}]};
const metric = {key:"TASKS",name:"Completed assignments",description:"Assigned practical jobs completed.",unit:"jobs",method:"COUNT",source:"TASK_COMPLETED",target:{min:2}};
const result = {metric,actual:1,variance:-1,denominator:null,status:"BELOW_EXPECTATION",coverage:"RECORDED_EVIDENCE",calculation:"Counted from completed assignments.",
  evidence:[{type:"TASK",id:"task1"}],evidenceCount:1,sampled:false,evidenceAccess:"AVAILABLE"};
const review = {id:"feedback1",feedback:"Check the completion record.",followup:"Discuss the next assignment.",createdAt:end,released:true,acknowledgedAt:null,supportTaskId:"task1",privateNote:"Internal feedback note"};
const report = {id:"report1",name:"Sample worker",job:"Outreach advisor",division:"Admissions",assignmentId:"assignment1",jobVersion:3,
  framework:"Work quality",frameworkVersionId:"version1",frameworkVersion:2,revision:0,status:"BELOW_EXPECTATION",periodStart:start,periodEnd:end,generatedAt:end,
  timezone:"Asia/Kolkata",canPip:true,canPipPrivate:true,permissions:{review:true,private:true,generate:true,"attention.manage":true},attention:[],reviews:[review],
  reviewNextCursor:"feedback2",results:[result],trends:[{key:"TASKS",status:"INSUFFICIENT_DATA"}]};
const objective = {key:"MILESTONE",objective:"Complete supervised intake",status:"IN_PROGRESS",source:"TASK_COMPLETED",baseline:"One completed intake",expectedImprovement:"Three verified intakes",
  dueAt:"2026-12-12T00:00:00Z",reviewAt:"2026-12-15T00:00:00Z",notes:"Review the submitted work."};
const planReview = {id:"review1",kind:"REVIEW",progress:"PROGRESSING",comment:"Reviewed evidence.",nextAction:"Continue supervised work.",createdAt:end,privateNote:"Private review detail",evidence:[choice]};
const plan = {id:"plan1",snapshotId:"report1",name:"Sample worker",title:"Intake accuracy",managerId:"manager1",status:"UNDER_REVIEW",revision:3,workerMessage:"Review each intake with your supervisor.",
  reason:"Manager assessment",privateNote:"Manager plan note",startAt:end,reviewAt:new Date("2026-12-20T00:00:00Z"),timezone:"Asia/Kolkata",requiredAck:true,acknowledgedAt:null,released:true,
  canManage:true,canReview:true,canRespond:true,canPrivate:true,objectives:[{...objective,key:"SECOND",objective:"Submit evidence",dueAt:"2026-12-18T00:00:00Z"},objective],
  supportActions:[{description:"Discuss the task",reference:choice}],reviews:[planReview],nextCursor:"review2",outcome:null};

async function screen(view:string,q:Record<string,string>={}) {
  return renderToStaticMarkup(await PerformanceWorkspace({userId:"viewer",base:view.startsWith("worker-")?"/gateway":"/admin",realm:"jobs",query:{view,...q}}));
}
function destination(html:string, title:string) {
  const match=html.match(new RegExp('<a [^>]*href="([^"]+)"[^>]*>'+title+'</a>'));
  expect(match,title).toBeTruthy(); return new URL(match![1].replaceAll("&amp;","&"),"http://localhost");
}
describe("performance report, evidence and improvement plan",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    reads.detail.mockResolvedValue(report);reads.options.mockResolvedValue(options);reads.evidenceOptions.mockResolvedValue(choices);
    reads.pipDetail.mockResolvedValue(plan);reads.list.mockResolvedValue({records:[report],timezone:report.timezone});
    reads.pips.mockResolvedValue({records:[plan]});
    reads.evidence.mockResolvedValue({snapshotId:"report1",type:"TASK",record:{title:"Review intake",status:"DONE",description:"Review the intake form.",dueDate:null,completionDate:end}});
  });
  it("restores list filters, list cursor, feedback page and the originating measure",async()=>{
    const q={search:"Sample",cursor:"list2",workspaceId:"work"};
    const list=await screen("worker-performance",q);
    const reportUrl=destination(list,"Work quality / 2026-11-01");
    expect(reportUrl.searchParams.get("cursor")).toBe("list2");
    const html=await screen("worker-performance-detail",{...q,snapshotId:"report1",reviewCursor:"feedback1"});
    const ev=destination(html,"Review intake");
    expect(Object.fromEntries(ev.searchParams)).toMatchObject({view:"worker-performance-evidence",metricKey:"TASKS",cursor:"list2",workspaceId:"work",reviewCursor:"feedback1"});
    const detail=await screen("worker-performance-evidence",Object.fromEntries(ev.searchParams));
    expect(reads.evidence).toHaveBeenCalledWith("viewer","report1",{type:"TASK",id:"task1"},false);
    const back=destination(detail,"Back to report");expect(back.hash).toBe("#TASKS");expect(back.searchParams.has("evidenceId")).toBe(false);
    expect(back.searchParams.get("reviewCursor")).toBe("feedback1");expect(destination(html,"Back to reports").searchParams.get("cursor")).toBe("list2");
  });
  it("keeps admin report filters compact and opens them for a selected search", async () => {
    const admin = async (search?: string) => renderToStaticMarkup(await PerformanceWorkspace({
      userId:"viewer", base:"/admin", realm:"jobs", adminViews:["performance"], query:{view:"performance", search},
    }));
    const initial = await admin();
    expect(initial).toContain("<summary>Find performance reports");
    expect(initial).not.toMatch(/<details[^>]* open=""><summary>Find performance reports/);
    expect(await admin("Sample")).toMatch(/<details[^>]* open=""><summary>Find performance reports/);
    expect(await screen("worker-performance")).not.toContain("<summary>Find performance reports");
  });
  it("shows the admin plan list, review date and links within the selected scope", async () => {
    reads.pips.mockResolvedValue({ records: [plan], nextCursor: "page2" });
    const html = renderToStaticMarkup(await PerformanceWorkspace({
      userId: "viewer", base: "/admin", realm: "jobs", adminViews: ["performance", "pips"],
      query: { view: "pips", companyId: "company1", divisionId: "division1" },
    }));
    expect(html).toContain("Search by plan title");
    expect(html).toContain("Under review");
    expect(html).toContain(plan.reviewAt.toISOString());
    expect(html).toContain("Shared with participant");
    expect(html).toContain("view=pip-detail&amp;companyId=company1&amp;divisionId=division1&amp;pipId=plan1");
    expect(html).toContain("cursor=page2");
  });
  it("distinguishes an empty plan directory from an empty search and respects report access", async () => {
    reads.pips.mockResolvedValue({ records: [], nextCursor: null });
    const render = async (views: string[], search?: string) => renderToStaticMarkup(await PerformanceWorkspace({
      userId: "viewer", base: "/admin", realm: "jobs", adminViews: views, query: { view: "pips", companyId: "company1", search },
    }));
    const first = await render(["performance", "pips"]);
    expect(first).toContain("No improvement plans yet");
    expect(first).toContain("View performance reports");
    const restricted = await render(["pips"]);
    expect(restricted).not.toContain("View performance reports");
    expect(restricted).not.toContain("Frameworks");
    const filtered = await render(["pips"], "unmatched");
    expect(filtered).toContain("No matching plans");
    expect(filtered).toContain("Clear filters");
    expect(filtered).toContain('href="/admin?view=pips&amp;companyId=company1"');
  });
  it("displays measured zero, target units, variance, sampling and insufficient history",async()=>{
    const zero = {...result,actual:0,variance:-2,evidenceCount:0,evidence:[]};
    const sampled = {...result,metric:{...metric,key:"CALLS",name:"Completed contacts",target:{min:32}},actual:30,variance:-2,evidenceCount:30,sampled:true};
    reads.detail.mockResolvedValue({...report,results:[zero,sampled]});
    const html=await screen("worker-performance-detail",{snapshotId:"report1"});
    for (const text of ["0 jobs","At least 2 jobs","-2 jobs","Insufficient data","30 source records at generation","Sample shown","Period end (exclusive)"]) expect(html).toContain(text);
    expect(html.indexOf("Period start")).toBeLessThan(html.indexOf("Completed assignments"));
  });
  it("distinguishes restricted and missing measurements, without a zero-source claim",async()=>{
    reads.detail.mockResolvedValue({...report,results:[{...result,actual:null,variance:null,status:"NOT_MEASURED",coverage:"NOT_AUTHORIZED",evidence:[],evidenceCount:0,sampled:false}]});
    const html=await screen("performance-detail",{snapshotId:"report1"});
    expect(html).toContain("Source access unavailable");expect(html).not.toContain("0 source records");expect(html).not.toContain("Record attention for this metric");expect(html).not.toContain("Create an improvement plan");
  });
  it("supports precise bounds, percentage-point variance and a zero denominator",async()=>{
    reads.detail.mockResolvedValue({...report,results:[{...result,actual:4,denominator:25,variance:-0.005,metric:{...metric,method:"PERCENTAGE",unit:"%",target:{min:4.005,max:10}}},{...result,status:"NOT_MEASURED",coverage:"NO_DENOMINATOR",actual:null,denominator:0,variance:null,evidenceCount:0,evidence:[],metric:{...metric,key:"EMPTY",method:"PERCENTAGE",unit:"%"}}]});
    const html=await screen("performance-detail",{snapshotId:"report1"});
    expect(html).toContain("4.005% to 10%");expect(html).toContain("-0.005 percentage points");expect(html).toMatch(/Denominator<\/dt><dd>0</);
  });
  it("keeps reviewer actions and private notes out of the worker report",async()=>{
    const own=await screen("worker-performance-detail",{snapshotId:"report1"});
    expect(reads.detail).toHaveBeenCalledWith("viewer","report1",false,undefined);
    expect(own).toContain("Acknowledge feedback");
    for(const text of ["Internal feedback note","Record attention for this metric","Correct this historical report","Create an improvement plan"]) expect(own).not.toContain(text);
    const staff=await screen("performance-detail",{snapshotId:"report1"});
    for(const text of ["Internal feedback note","Record attention for this metric","Save review","Correct this historical report","Create an improvement plan"]) expect(staff).toContain(text);
    expect(staff).not.toContain("Acknowledge feedback");
  });
  it.each([
    ["TASK",{title:"Intake check",status:"IN_PROGRESS",dueDate:null,completionDate:new Date("2026-12-01T10:02:03.125Z")},["Intake check","10:02:03.125 UTC","Not recorded","In progress"]],
    ["LEAD",{name:"Enquiry",source:"MANUAL",priority:"HIGH",workflowInstance:{currentState:{name:"Ready for verification"}}},["Ready for verification","Manual","High"]],
    ["FOLLOWUP",{purpose:"Call back",status:"COMPLETED",scheduledAt:start,completedAt:end,nextAction:"Send guide",outcome:"Connected"},["Call back","Send guide","Connected"]],
    ["REPORT",{reportDate:"2026-11-30",revision:0,submittedAt:end,notes:"Checked work"},["30 Nov 2026","Revision","Checked work"]],
    ["TRAINING",{key:"TASK_01",phase:"OJT",status:"APPROVED",completedAt:end},["TASK_01","Approved","Training phase"]],
    ["SOP_RECEIPT",{version:{title:"Intake guide",number:4},readAt:start,acknowledgedAt:end},["Intake guide","Version number","Acknowledged"]],
    ["BLOCKER",{reason:"Waiting for documents",description:"Ask the supervisor",status:"OPEN",createdAt:start,resolvedAt:null},["Waiting for documents","Ask the supervisor","Not recorded"]],
  ] as const)("formats the authorized %s source fields",async(type,record,expected)=>{
    reads.evidence.mockResolvedValue({type,record,snapshotId:"report1"});
    const html=await screen("performance-evidence",{snapshotId:"report1",evidenceType:type,evidenceId:"source1"});
    for(const item of expected) expect(html).toContain(item);
    expect(html).not.toContain("[object Object]");expect(reads.detail).not.toHaveBeenCalled();expect(reads.options).not.toHaveBeenCalled();
  });
  it("shows release, acknowledgement, objectives in due order and bounded review history",async()=>{
    const q={pipId:"plan1",cursor:"directory",reviewCursor:"history",search:"Intake"};
    const html=await screen("worker-pip",q);
    expect(reads.pipDetail).toHaveBeenCalledWith("viewer","plan1",false,"history");
    expect(html.indexOf("Complete supervised intake")).toBeLessThan(html.indexOf("Submit evidence"));
    expect(html).toContain("Provide comments and evidence");expect(html).toContain("Acknowledge plan");expect(html).toContain("Objective review");
    for(const text of ["Manager plan note","Manager assessment","Private review detail","Amend improvement plan"]) expect(html).not.toContain(text);
    expect(destination(html,"Back to improvement plans").searchParams.get("cursor")).toBe("directory");
    expect(destination(html,"Next page").searchParams.get("reviewCursor")).toBe("review2");
  });
  it("keeps management actions bound to the plan state and independent grants",async()=>{
    reads.pipDetail.mockResolvedValue({...plan,status:"DRAFT",released:false});const draft=await screen("pip-detail",{pipId:"plan1"});
    expect(draft).toContain("Activate plan");expect(draft).not.toContain("Record plan review");
    reads.pipDetail.mockResolvedValue(plan);const review=await screen("pip-detail",{pipId:"plan1"});
    expect(review).toContain("Complete reviewed plan");expect(review).toContain("Cancel plan");expect(review).toContain("Manager plan note");
    reads.pipDetail.mockResolvedValue({...plan,status:"COMPLETED",outcome:"Objectives verified",canPrivate:false});
    const closed=await screen("pip-detail",{pipId:"plan1"});
    expect(closed).toContain("Objectives verified");expect(closed).not.toContain("Private review detail");expect(closed).not.toContain("Cancel plan");expect(closed).not.toContain("Amend improvement plan");
  });
  it("provides a scoped recovery link for missing, denied and empty records",async()=>{
    const missing=await screen("pip-detail",{companyId:"org"});expect(missing).toContain("Improvement plan unavailable");
    expect(destination(missing,"Back to improvement plans").searchParams.get("view")).toBe("pips");
    reads.evidence.mockRejectedValue(new AccessError("private identifier"));
    const denied=await screen("worker-performance-evidence",{snapshotId:"report1",evidenceType:"TASK",evidenceId:"outside"});
    expect(denied).toContain('role="alert"');expect(denied).not.toContain("private identifier");expect(destination(denied,"Back to report").searchParams.get("snapshotId")).toBe("report1");
    reads.detail.mockResolvedValue({...report,results:[],reviews:[]});const empty=await screen("worker-performance-detail",{snapshotId:"report1"});
    expect(empty).toContain("No measures are visible");expect(empty).toContain("No feedback on this page");
  });
});
