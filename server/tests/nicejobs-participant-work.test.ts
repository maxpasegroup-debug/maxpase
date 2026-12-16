import type { Prisma, PrismaClient } from "@prisma/client";
import { afterEach, expect, it, vi } from "vitest";
import { createEmployeeService, employeeService, dayBounds } from "@server/services/nicejobs/employee";
import { createNiceJobsAccessContext } from "@server/services/authorization/engine";
import { dailyMentor } from "@server/services/nicejobs/daily-mentor";
import { readParticipantEnrollments, readTrainingMissions } from "@server/services/nicejobs/participant-journey-read";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { readAssignedWork } from "@server/services/nicejobs/participant-work";

vi.mock("@server/services/authorization/engine",async load=>({...await load<typeof import("@server/services/authorization/engine")>(),createNiceJobsAccessContext:vi.fn()}));
afterEach(()=>vi.restoreAllMocks());

const clock=new Date("2026-11-27T18:00:00.000Z");
const limits=dayBounds("2026-11-27","Asia/Kolkata");
const base={id:"t",title:"Task",status:"TODO",niceJobsAssignmentId:"aira",startDate:null,dueDate:null,completionDate:null,
  description:null,blockers:[],prerequisites:[],goal:null,milestone:null,project:null};
function assignment(id:string,divisionId:string,role:string) {
  return {id,divisionId,profile:{companyId:"co",personId:"rahul",person:{status:"ACTIVE"}},version:{title:role,template:{companyId:"co",productId:"jobs"}},
    onboardingId:"enrolled",readinessReviewId:"verified",onboarding:{status:"READY"},readinessReview:{kind:"READINESS",outcome:"READY"},
    division:{parentId:"co",status:"ACTIVE"},status:"ACTIVE",lifecycle:"ACTIVE",activatedAt:clock,startDate:clock,endDate:null};
}
it("scopes tasks and exact local-day counts to the participant’s readable active assignments",async()=>{
  const allowed=["aira-area","nidus-area","closed-area"];
  vi.mocked(createNiceJobsAccessContext).mockResolvedValue({
    active:true,user:{personId:"rahul"},nodes:[],grants:[],organizationIds:()=>allowed,
    requireAccess:vi.fn(),decide:async(key:string,scope:{organizationId:string})=>({allowed:allowed.includes(scope.organizationId) && !(key==="nicejobs.work.perform" && scope.organizationId==="nidus-area")})
  } as unknown as Awaited<ReturnType<typeof createNiceJobsAccessContext>>);
  const db={organization:{findUnique:async()=>({id:"co",type:"COMPANY",status:"ACTIVE",company:{status:"ACTIVE"}})},
    product:{findUnique:async()=>({id:"jobs",status:"ACTIVE",division:{slug:"aira-career-hub",parentId:"co",status:"ACTIVE"}})},
    person:{findFirst:async()=>({id:"rahul"})},user:{findUniqueOrThrow:async()=>({timezone:"Asia/Kolkata"})},
    niceJobsAssignment:{findMany:vi.fn().mockResolvedValue([
      assignment("aira","aira-area","Advisor"),assignment("nidus","nidus-area","Mentor"),
      assignment("unauthorized","hidden-area","Hidden"),{...assignment("closed","closed-area","Ended"),endDate:clock}
    ])},task:{findMany:vi.fn().mockResolvedValue([{...base,id:"one"},{...base,id:"two",niceJobsAssignmentId:"nidus"}]),
      count:vi.fn().mockResolvedValueOnce(5).mockResolvedValueOnce(28)}};
  const client={$transaction:(work:(tx:typeof db)=>unknown)=>work(db)} as unknown as PrismaClient;
  const result=await createEmployeeService(client,()=>clock).participantWork("account");
  expect(db.niceJobsAssignment.findMany.mock.calls[0][0].where.profile).toEqual({companyId:"co",personId:"rahul"});
  const scopes=db.task.findMany.mock.calls[0][0].where;
  expect(scopes.OR.map((scope:{niceJobsAssignmentId:string})=>scope.niceJobsAssignmentId)).toEqual(["aira","nidus"]);
  expect(scopes.OR).toEqual(["aira","nidus"].map(id=>expect.objectContaining({niceJobsAssignmentId:id,assigneePersonId:"rahul",organizationId:id+"-area"})));
  expect(db.task.count.mock.calls.map(([query])=>query.where.AND)).toEqual([
    [scopes,{status:"COMPLETED",completionDate:{gte:limits.start,lt:limits.end}}],
    [scopes,{status:{in:["BACKLOG","TODO","IN_PROGRESS","BLOCKED"]},dueDate:{gte:limits.start,lt:limits.end}}]
  ]);
  expect(result.totals).toEqual({completed:5,total:33});
  expect(result.records.map(r=>[r.opportunity,r.actionable])).toEqual([["Advisor",true],["Mentor",false]]);
});

it("resumes the eligible second-role task first at equal urgency and withholds blocked work",async()=>{
  const rows=[{...base,id:"avail",dueDate:clock},{...base,id:"blocked",dueDate:new Date(0),blockers:[{id:"private"}]},
    {...base,id:"prereq",prerequisites:[{id:"private"}]},{...base,id:"backlog",status:"BACKLOG"},
    {...base,id:"resume",status:"IN_PROGRESS",niceJobsAssignmentId:"nidus",dueDate:clock}];
  const db={task:{count:async()=>0,findMany:vi.fn().mockResolvedValue(rows)}} as unknown as Prisma.TransactionClient;
  const work=await readAssignedWork(db,["aira","nidus"].map(id=>({id,title:id,where:{niceJobsAssignmentId:id},canPerform:true})),limits,clock,true);
  expect(work.records.filter(row=>row.actionable).map(row=>row.id)).toEqual(["avail","resume"]);
  expect(JSON.stringify(work)).not.toContain("private");
  const source=vi.spyOn(employeeService,"participantWork").mockResolvedValue({...work,timezone:"Asia/Kolkata",report:null});
  const space={applications:{status:"UNAUTHORIZED" as const,data:null},learning:{status:"UNAUTHORIZED" as const,data:null}};
  const picked=await dailyMentor("rahul",true,space,{vision:null,target:null});
  expect(source).toHaveBeenCalledWith("rahul",true);
  expect(picked.action).toMatchObject({action:"task",anchor:"task-resume"});
  source.mockResolvedValue({...work,records:[],timezone:"Asia/Kolkata",report:{id:"nidus",title:"Mentor"}});
  expect((await dailyMentor("rahul",true,space,{vision:null,target:null})).action).toMatchObject({action:"report",workspaceId:"nidus"});
});

it("lists every scoped enrollment and deduplicates the highlighted activity between training pages",async()=>{
  vi.spyOn(onboardingService,"list").mockResolvedValueOnce({records:[{id:"1"},{id:"2"},{id:"3"}],nextCursor:"3"} as never)
    .mockResolvedValueOnce({records:[{id:"4"}],nextCursor:null} as never);
  expect((await readParticipantEnrollments("rahul")).records).toHaveLength(4);
  vi.spyOn(onboardingService,"detail").mockResolvedValueOnce({title:"Mentor",reference:"own",progress:[{id:"promoted"},{id:"first"}],nextCursor:"first"} as never)
    .mockResolvedValueOnce({reference:"own",progress:[{id:"promoted"},{id:"last"}],nextCursor:null} as never);
  expect((await readTrainingMissions("rahul","own")).progress.map(row=>row.id)).toEqual(["promoted","first","last"]);
});
