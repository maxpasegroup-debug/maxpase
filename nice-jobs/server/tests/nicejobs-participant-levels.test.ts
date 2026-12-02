import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { buildParticipantLevels } from "@server/services/nicejobs/participant-levels";
import { evaluateLevelRule, readLevelEligibility } from "@server/services/nicejobs/level-eligibility";
import { applyCommand, derive } from "@demo/engine";
import { demoQuizPolicy, quizzes } from "@demo/catalog";
import { seedScenario } from "@demo/scenarios";

const requirement = { sourceCode:"JOB-001" as const, requireReadiness:true, verifiedAdmissions:3 };
type Input=Parameters<typeof buildParticipantLevels>[0];
const empty:Input={profile:false,target:false,orientation:{ecosystem:false,plan:false},jobs:[],applications:[],training:[],eligibility:new Map()};
const job = (code:string,id:string,rule:typeof requirement|null) => ({code,id,title:code==="JOB-001"?"Academic Advisor":"Mentor",description:"Published opportunity",disclosure:{journey:{title:code==="JOB-001"?"AIRA":"Nidus",order:code==="JOB-001"?20:30,prerequisite:rule}}}) as Input["jobs"][number];
const aira=job("JOB-001","aira",null), nidus=job("JOB-DCM","nidus",requirement);
describe("live participant journey",()=>{
  it("always provides five distinct detail chapters and publishes only approved requirements",()=>{
    expect(buildParticipantLevels(empty).map(l=>[l.id,l.status])).toEqual([
      ["level-1","Active"],["level-2","Locked"],["level-3","Locked"],["level-4","Coming soon"],["level-5","Coming soon"]]);
    const rows=buildParticipantLevels({...empty,profile:true,target:true,orientation:{ecosystem:true,plan:true},jobs:[aira,nidus],eligibility:new Map([["nidus",null]])});
    expect(rows.map(l=>l.status)).toEqual(["Completed","Available","Locked","Coming soon","Coming soon"]);
    expect(rows.slice(3).every(l=>!l.code&&!l.job&&!l.training)).toBe(true);
    expect(buildParticipantLevels({...empty,jobs:[job("JOB-DCM","nidus",null)]})[2].status).toBe("Available");
  });
  it("reads the lifetime prerequisite across published AIRA versions for this participant and company",async()=>{
    const readiness=vi.fn().mockResolvedValue({id:"approved-review"});
    const admissions=vi.fn().mockResolvedValue([]);
    const db={niceJobsOnboarding:{findFirst:readiness},niceJobsAdmission:{findMany:admissions}} as unknown as Prisma.TransactionClient;
    expect(await readLevelEligibility(db,{companyId:"co",productId:"portal",personId:"person"},requirement)).toEqual({ready:true,verified:0,eligible:false});
    expect(readiness.mock.calls[0][0].where.application).toMatchObject({candidateId:"person",companyId:"co",area:{version:{template:{code:"JOB-001",productId:"portal"}}}});
    expect(admissions.mock.calls[0][0].where.AND).toContainEqual(expect.objectContaining({companyId:"co",referral:{version:{template:{companyId:"co",productId:"portal",code:"JOB-001"}},assignment:{profile:{personId:"person",companyId:"co"}}}}));
    expect(evaluateLevelRule(requirement,false,4).eligible).toBe(false);
    expect(evaluateLevelRule(requirement,true,2).eligible).toBe(false);
    expect(evaluateLevelRule(requirement,true,3).eligible).toBe(true);
  });
  it("keeps accepted work accessible and differentiates ready or completed training from an open vacancy",()=>{
    const accepted={code:"JOB-001",reference:"own",title:"Advisor",status:"OFFER_ACCEPTED",updatedAt:new Date()} as Input["applications"][number];
    const trained={reference:"own",status:"READY",readinessStatus:"READY",orientation:{required:1,completed:1},ojt:{required:2,completed:2}} as Input["training"][number];
    const base={...empty,jobs:[aira,nidus],applications:[accepted],training:[trained]};
    const inProgress=buildParticipantLevels({...base,eligibility:new Map([["nidus",evaluateLevelRule(requirement,true,2)]])});
    expect(inProgress.slice(1,3).map(l=>l.status)).toEqual(["Active","Locked"]);
    expect(inProgress[1].progress).toBe(86);
    expect(buildParticipantLevels({...base,eligibility:new Map([["nidus",evaluateLevelRule(requirement,true,3)]])}).slice(1,3).map(l=>l.status)).toEqual(["Completed","Available"]);
    expect(buildParticipantLevels({...base,jobs:[],training:[]})[1].status).toBe("Active");
  });
});
describe("demo assessment attempts",()=>{
  it("persists incorrect attempts, supports a retry and enforces the configured cap",()=>{
    const start=applyCommand(seedScenario("aira-training"),{type:"complete-task",taskId:"l2-m03-t1"});
    const task=derive(start).missions.find(m=>m.id==="l2-m03")!.tasks[1];
    const quiz=quizzes.find(q=>q.id===task.quizId)!;
    const wrong={type:"complete-task" as const,taskId:task.id,answer:String((quiz.correctIndex+1)%quiz.options.length)};
    const first=applyCommand(start,wrong);
    expect(first.taskProgress[task.id]).toMatchObject({quizAttempts:1,completedAt:null});
    const passed=applyCommand(first,{...wrong,answer:String(quiz.correctIndex)});
    expect(passed.taskProgress[task.id].completedAt).toBeTruthy();
    expect(passed.taskProgress[task.id].quizAttempts).toBe(2);
    let state=first;for(let i=1;i<demoQuizPolicy.maxAttempts;i++)state=applyCommand(state,wrong);
    expect(()=>applyCommand(state,{...wrong,answer:String(quiz.correctIndex)})).toThrow(/limit/);
  });
});

it("preserves an activity draft without completing or unlocking the next task",()=>{
  const input = applyCommand(seedScenario("new"),{type:"complete-task",taskId:"l1-m01-t1"});
  const cmd = {type:"save-task-draft" as const,taskId:"l1-m02-t1",response:"Saturday mornings"};
  const saved=applyCommand(input,cmd);
  const mission=derive(saved).missions.find(m=>m.id==="l1-m02")!;
  expect(mission.tasks[0]).toMatchObject({status:"In Progress",draft:"Saturday mornings",completedAt:null});
  expect(applyCommand(saved,cmd)).toBe(saved);
  expect(()=>applyCommand(input,{...cmd,taskId:"l3-m01-t1"})).toThrow(/prerequisites/);
});
