import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeadWorkspace } from "@server/views/app/nicejobs/lead-workspace";
import { AccessError } from "@server/services/authorization/engine";

const reads = vi.hoisted(() => ({ list:vi.fn(), detail:vi.fn(), workers:vi.fn(), followups:vi.fn(), configuration:vi.fn(), day:vi.fn() }));
vi.mock("@server/services/nicejobs/leads", () => ({leadService:reads}));
vi.mock("@server/services/nicejobs/employee", () => ({employeeService:reads}));
vi.mock("@server/view-actions/ssr-function", () => ({applicationAction:vi.fn()}));
vi.mock("next/navigation", async real => ({...await real<typeof import("next/navigation")>(), useRouter:()=>({refresh:vi.fn()})}));

const timezone = "Asia/Kolkata";
const asOf = new Date("2026-12-10T10:00:00Z");
const row = {id:"lead1", name:"Sample enquiry", currentWorkerAssignmentId:"worker1", priority:"HIGH", source:"REFERRAL", revision:3,
  updatedAt:asOf, workflowInstance:{currentState:{key:"NEW"}}};
const earlier = {id:"f1", leadId:row.id, lead:{name:row.name}, scheduledAt:new Date("2026-12-10T03:00:00Z"), type:"CALL", purpose:"Review documents", state:"DUE", status:"SCHEDULED", revision:4};
const later = {...earlier, id:"f2", scheduledAt:new Date("2026-12-10T12:00:00Z"), state:"SCHEDULED", purpose:"Confirm appointment"};
const next = {...later, id:"f3",scheduledAt:new Date("2026-12-10T19:00:00Z"),purpose:"Send course details"};
const calendar = {...earlier, id:"f4",purpose:"Return requested call"};
const day = {timezone, asOf, leads:{counts:{overdue:2,today:3},due:[earlier,later,calendar],overdue:[earlier,calendar],upcoming:[next]}};
const detail = {lead:{...row,phone:"+12025550100",email:"sample@example.test",location:"Pune",status:"NEW",assigned:true,policyId:"policy1",
    companyName:"Sample company",divisionName:"Admissions",companyId:"org",divisionId:"div",ownerName:"Sample worker"},
  nextAction:"Discuss intake",nextFollowup:earlier,latestActivity:{kind:"CONTACT", createdAt:asOf},timezone,
  own:true,canPerform:true,canAssign:false,canUnassign:false,canAssist:true,canRemind:false,transitions:[{id:"t1",toState:{key:"CONTACTED"}}],
  followups:[earlier,later],followupNextCursor:"follow-next",nextCursor:"activity-next",historyNextCursor:"history-next",
  activity:[{id:"a1",kind:"CONTACT",createdAt:asOf,visibility:"WORKER",metadata:{notes:"Documents discussed"}}],
  history:[{id:"h1",status:"ACTIVE",assignedAt:asOf,reason:"Assigned for intake"}]};
const manager = {...detail,own:false,canAssign:true,canUnassign:true,canAssist:false,canRemind:true};

async function screen(view:string, query:Record<string,string>={}, staff=false) {
  return renderToStaticMarkup(await LeadWorkspace({userId:"viewer",realm:"jobs",base:staff?"/admin":"/gateway",
    requireOwn:!staff && view==="lead-detail",query:{view,...(staff && {control:"boss"}),...query}}));
}
function link(html:string,label:string) {
  const anchor = html.match(new RegExp('<a [^>]*href="([^"]+)"[^>]*>'+label+'</a>'));
  expect(anchor, label).toBeTruthy();
  return new URL(anchor![1].replaceAll("&amp;","&"),"http://localhost");
}
describe("assigned leads, follow-up queue and lead detail",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    reads.list.mockResolvedValue({records:[row],nextCursor:"more-leads",timezone});
    reads.followups.mockResolvedValue({records:[next,later,earlier],nextCursor:"more-followups",timezone});
    reads.day.mockResolvedValue(day);reads.detail.mockResolvedValue(detail);
    reads.workers.mockResolvedValue({records:[{id:"worker2",name:"Eligible colleague"}],nextCursor:"next-worker"});
  });
  it("reads assigned leads with self scope and preserves the selected filters and page in detail links",async()=>{
    const html=await screen("my-leads",{search:"Sample",source:"REFERRAL",priority:"HIGH",from:"2026-12-01",cursor:"page2"});
    expect(reads.list).toHaveBeenCalledWith("viewer",{search:"Sample",source:"REFERRAL",priority:"HIGH",from:"2026-12-01T00:00:00.000Z",after:"page2"},true);
    const target=link(html,"Sample enquiry").searchParams;
    expect(Object.fromEntries(target)).toMatchObject({view:"lead-detail",leadId:"lead1",fromView:"my-leads",search:"Sample",cursor:"page2"});
    expect(html).toContain("High priority");expect(html).not.toContain("Claim this lead");
  });
  it("keeps the search and date inputs available after an invalid date range",async()=>{
    const { leadQuery }=await import("@server/services/nicejobs/lead-input");
    reads.list.mockImplementation((_user, input)=>leadQuery.parse(input));
    const html=await screen("my-leads",{search:"Sample",from:"2026-12-20",until:"2026-12-10"});
    expect(html).toContain("end date on or after the start date");
    for(const val of ["Sample","2026-12-20","2026-12-10"]) expect(html).toContain('value="'+val+'"');
  });
  it("shows claim instead of a private record link in the available queue",async()=>{
    reads.list.mockResolvedValue({records:[{...row,currentWorkerAssignmentId:null}],timezone});
    const html=await screen("my-leads",{queue:"available"});
    expect(html).toContain("Claim this lead");expect(html).toContain("Claim lead");expect(html).toContain("Unassigned");
    expect(html).not.toContain("view=lead-detail");
  });
  it("groups contacts by local day and time, with each contact appearing once",async()=>{
    const html=await screen("my-followups");
    const order=["Review documents","Confirm appointment","Send course details"];
    for (const purpose of [...order,calendar.purpose]) expect(html.split(purpose).length).toBe(2);
    expect(html.indexOf(order[0])).toBeLessThan(html.indexOf(order[1]));expect(html.indexOf(order[1])).toBeLessThan(html.indexOf(order[2]));
    expect(html).toContain("More contacts on the calendar");expect(html).toContain("focusFollowup=f1#lead-followups");
  });
  it("separates filtered work, empty calendars and the end of a cursor page",async()=>{
    reads.followups.mockResolvedValue({records:[],nextCursor:null,timezone});
    const html=await screen("my-followups",{queue:"attention",search:"unmatched",cursor:"last"});
    expect(reads.followups).toHaveBeenCalledWith("viewer",{queue:"attention",search:"unmatched",after:"last"});
    expect(html).toContain("End of this queue");expect(html).not.toContain(calendar.purpose);
    expect(link(html,"First page").searchParams.get("search")).toBe("unmatched");
    expect(await screen("my-followups",{search:"unmatched"})).toContain("No matching follow-ups");
    reads.day.mockResolvedValue({...day,leads:{counts:null,status:"NOT_CONFIGURED"}});
    expect(await screen("my-followups")).toContain("Lead work is not configured");expect(await screen("my-followups")).toContain("No follow-ups scheduled");
  });
  it("places next contact first and returns to the originating participant queue",async()=>{
    const html=await screen("lead-detail",{leadId:"lead1",fromView:"my-followups",focusFollowup:"f2",cursor:"page2",queue:"today",activityCursor:"a",followupCursor:"f",historyCursor:"h"});
    expect(reads.detail).toHaveBeenCalledWith("viewer","lead1","a","f","h",true);
    expect(html.indexOf("Next contact")).toBeLessThan(html.indexOf("Edit enquiry"));
    expect(html).toContain('href="tel:+12025550100"');expect(html).toContain("Request manager assistance");
    expect(html).not.toContain("Find eligible worker");
    expect(html.indexOf("<h3>Confirm appointment")).toBeLessThan(html.indexOf("<h3>Review documents"));
    expect(Object.fromEntries(link(html,"Back to follow-up queue").searchParams)).toEqual({view:"my-followups",cursor:"page2",queue:"today"});
    expect(html).toContain("Documents discussed"); expect(html).toContain("Assigned for intake");
  });
  it("keeps staff-only management, authorized worker search and pool navigation scoped",async()=>{
    reads.detail.mockResolvedValue(manager);
    const html=await screen("lead-detail",{leadId:"lead1",fromView:"lead-pool",companyId:"org",divisionId:"div",workerSearch:"Eligible",workerCursor:"w2",cursor:"page2"},true);
    expect(reads.workers).toHaveBeenCalledWith("viewer","policy1","Eligible","w2");expect(reads.detail.mock.calls[0].at(-1)).toBe(false);
    for(const text of ["Assign or reassign lead","Unassign lead","Send in-app reminder","Visibility"]) expect(html).toContain(text);
    expect(html).not.toContain("Follow-up SOP");expect(html).not.toContain("Request manager assistance");
    expect(Object.fromEntries(link(html,"Back to lead pool").searchParams)).toMatchObject({view:"lead-pool",companyId:"org",divisionId:"div",cursor:"page2"});
    expect(link(html,"Back to lead pool").searchParams.has("workerSearch")).toBe(false);
    expect(Object.fromEntries(link(html,"Lead policies").searchParams)).toEqual({view:"lead-policies",companyId:"org",divisionId:"div"});
    expect(html).not.toMatch(/view=active-workforce|view=finance-wallets/);
  });
  it("leaves closed records readable and preserves the admission tracker return filters",async()=>{
    reads.detail.mockResolvedValue({...manager,canPerform:false,lead:{...manager.lead,status:"CLOSED"},followups:[],history:[],activity:[]});
    const html=await screen("lead-detail",{leadId:"lead1",fromTracker:"1",stage:"ready",cursor:"tracker2",focusFollowup:"missing"});
    expect(link(html,"Back to Admission Tracker").searchParams.get("cursor")).toBe("tracker2");
    expect(html).toContain("outside this page");expect(html).toContain("No activity recorded on this page");
    expect(html).not.toContain("Record contact and outcome");expect(html).not.toContain("Unassign lead");expect(reads.workers).not.toHaveBeenCalled();
  });
  it("uses the themed recovery state for a denied read without disclosing the service error",async()=>{
    reads.detail.mockRejectedValue(new AccessError("private participant"));
    const html=await screen("lead-detail",{leadId:"denied"});expect(html).toContain("Lead workspace unavailable");
    expect(html).toContain('role="alert"');expect(html).not.toContain("private participant");expect(html).not.toContain("Sample enquiry");
  });
});
