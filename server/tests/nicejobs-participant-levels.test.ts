import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { buildParticipantLevels } from "@server/services/nicejobs/participant-levels";
import { evaluateLevelRule, readLevelEligibility } from "@server/services/nicejobs/level-eligibility";
import { applicationService } from "@server/services/nicejobs/applications";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { latestJobPostings, missionJobOpenings, readParticipantJourney } from "@server/services/nicejobs/participant-journey-read";
import { journeyProfile } from "@server/services/nicejobs/journey-profile";
import { applyCommand, derive } from "@demo/engine";
import { demoQuizPolicy, quizzes } from "@demo/catalog";
import { seedScenario } from "@demo/scenarios";

vi.mock("@server/services/nicejobs/participant-assignments", () => ({ readParticipantAssignments: vi.fn().mockResolvedValue([]) }));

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
  it("uses the assigned job at each level, keeps empty previews and follows the current published version", () => {
    const custom = {...aira, id:"latest",code:"FIELD",title:"Field practice",disclosure:null};
    const levels=buildParticipantLevels({...empty,jobs:[aira,nidus,custom],levelJobs:["FIELD",null,"JOB-DCM","JOB-001",null]});
    expect(levels.map(level => level.code ?? null)).toEqual(["FIELD",null,"JOB-DCM","JOB-001",null]);
    expect(levels[0]).toMatchObject({id:"level-1",name:"Field practice",status:"Available",job:{id:"latest"}});
    expect(levels[1].status).toBe("Coming soon");
    expect(levels[2].status).toBe("Locked");
  });
  it("builds one real job per level, keeps saved order and includes roles beyond the old five slots", () => {
    const roles = Array.from({ length: 7 }, (_, i) => ({ id: "role-" + i, title: "Job " + i, slots: 2,
      remaining: i === 5 ? 0 : 2, minimumCompletedLevels: 0, incentive: "Published terms" }));
    const jobs = [{ ...aira, roles }] as Input["jobs"];
    const levels = buildParticipantLevels({ ...empty, jobsOnly: true, jobs, levelJobs: [null, "JOB-001/role-4", null] });
    expect(levels.map(level => level.name)).toEqual(["Job 4", "Job 0", "Job 1", "Job 2", "Job 3", "Job 5", "Job 6"]);
    expect(levels[5]).toMatchObject({ status: "Locked", jobKey: "JOB-001/role-5" });
    expect(levels[0].job?.roles?.map(role => role.id)).toEqual(["role-4"]);
    expect(buildParticipantLevels({ ...empty, jobsOnly: true })).toEqual([]);
  });
  it("does not create job levels from old drafts or pending recruitment records", () => {
    const applications = ["DRAFT", "APPROVED", "OFFER_ACCEPTED"].map((status, index) => ({
      reference: "record-" + index, code: "OLD-" + index, title: "Previous job " + index, status, updatedAt: new Date()
    })) as Input["applications"];
    const levels = buildParticipantLevels({ ...empty, jobsOnly: true, applications, jobs: [{ ...aira, description: "" }] });
    expect(levels.map(level => level.code)).toEqual(["JOB-001", "OLD-2"]);
    expect(levels[0].status).toBe("Available");
    expect(levels[0].description).toContain("job details and lessons");
    expect(levels[1].status).toBe("Active");
  });
  it("shows the three latest open postings by publication date and counts a multi-role posting once", () => {
    const posting = (id: string, day: number) => ({ ...aira, id, publishedAt: new Date(Date.UTC(2026, 11, day)) });
    const role = { id: "advisor", title: "Advisor", incentive: "", slots: 2, remaining: 1, minimumCompletedLevels: 0, completedLevels: undefined };
    const postings = [posting("old", 4), posting("second", 14), { ...posting("latest", 16), roles: [role, { ...role, id: "mentor" }] },
      { ...posting("full", 17), roles: [{ ...role, remaining: 0 }] }, posting("third", 12)];
    const latest = latestJobPostings(postings);
    expect(latest.map(job => job.versionId)).toEqual(["latest", "second", "third"]);
    expect(latest[0]).toMatchObject({ slots: 2, role: undefined });
    expect(latestJobPostings([])).toEqual([]);
  });
  it("shows each role in its published destination and evaluates its eligibility independently of its position", () => {
    const role = (id: string, minimumCompletedLevels: number, remaining: number) => ({
      id, title: id, incentive: "", slots: 2, minimumCompletedLevels, remaining, completedLevels: 1,
    });
    const job = { ...aira, roles: [role("open", 0, 1), role("mentor", 2, 1), role("full", 2, 0), role("advanced", 5, 1)] };
    const levelJobs = [null, "JOB-001/mentor", null, "JOB-001/open", null];
    const levels = buildParticipantLevels({ ...empty, jobs: [job], levelJobs });
    expect(levels.map(level => level.postingRoleId)).toEqual([undefined, "mentor", undefined, "open", undefined]);
    expect(levels[1]).toMatchObject({name: "mentor", status: "Locked"});
    expect(levels[3]).toMatchObject({name: "open", status: "Available"});
    expect(missionJobOpenings([job], levelJobs).map(row => row.title)).toEqual(["advanced"]);
    expect(missionJobOpenings([job], ["JOB-001",null,null,null,null]).map(row => row.title)).toEqual(["mentor", "advanced"]);
    expect(buildParticipantLevels({ ...empty, jobs: [{ ...job, roles: [role("locked", 2, 1)] }] })[1].status).toBe("Locked");
    expect(buildParticipantLevels({ ...empty, jobs: [{ ...job, roles: [role("available", 1, 1)] }] })[1].status).toBe("Available");
  });
  it("credits completed practical work only to the assigned role after a swap", () => {
    const roles = ["advisor","tutor"].map(id => ({id, title:id, slots:2, remaining:1, minimumCompletedLevels:0, incentive:""}));
    const jobs = [{...aira, code:"CAMPUS", roles}] as Input["jobs"];
    const applications = roles.map(role => ({ id:role.id, postingRoleId:role.id, reference:role.id, versionId:aira.id,
      code:"CAMPUS", title:role.title, status:"OFFER_ACCEPTED", updatedAt:new Date() })) as Input["applications"];
    const assignments = [{id:"work", applicationId:"tutor", versionId:aira.id, templateCode:"CAMPUS", total:1, completed:1}];
    const levels = buildParticipantLevels({...empty, jobs, applications, assignments, levelJobs:["CAMPUS/tutor",null,"CAMPUS/advisor",null,null]});
    expect(levels[0]).toMatchObject({status:"Completed", assignment:{id:"work"}});
    expect(levels[2]).toMatchObject({status:"Active", assignment:undefined});
  });
  it("reads the lifetime prerequisite across published AIRA versions for this participant and company",async()=>{
    const readiness=vi.fn().mockResolvedValue({id:"approved-review"});
    const admissions=vi.fn().mockResolvedValue([]);
    const practical=vi.fn().mockResolvedValue(null);
    const db={niceJobsLevelLead:{count:async()=>0},niceJobsAssignment:{findFirst:practical},niceJobsOnboarding:{findFirst:readiness},niceJobsAdmission:{findMany:admissions}} as unknown as Prisma.TransactionClient;
    expect(await readLevelEligibility(db,{companyId:"co",productId:"portal",personId:"person"},requirement)).toEqual({ready:true,verified:0,eligible:false});
    expect(readiness.mock.calls[0][0].where.application).toMatchObject({candidateId:"person",companyId:"co",area:{version:{template:{code:"JOB-001",productId:"portal"}}}});
    expect(admissions.mock.calls[0][0].where.AND).toContainEqual(expect.objectContaining({companyId:"co",referral:{version:{template:{companyId:"co",productId:"portal",code:"JOB-001"}},assignment:{profile:{personId:"person",companyId:"co"}}}}));
    expect(practical.mock.calls[0][0].where.tasks).toEqual({
      some: { isLevelTraining: true, assigneePersonId: "person", status: "COMPLETED" },
      none: { isLevelTraining: true, assigneePersonId: "person", status: { notIn: ["COMPLETED", "CANCELLED"] } },
    });
    readiness.mockResolvedValue(null);
    expect((await readLevelEligibility(db, { companyId: "co", productId: "portal", personId: "person" }, requirement)).ready).toBe(false);
    practical.mockResolvedValue({ id: "trained-assignment" });
    expect(await readLevelEligibility(db, { companyId: "co", productId: "portal", personId: "person" }, requirement))
      .toEqual({ ready: true, verified: 0, eligible: false });
    expect(evaluateLevelRule(requirement,false,4).eligible).toBe(false);
    expect(evaluateLevelRule(requirement,true,2).eligible).toBe(false);
    expect(evaluateLevelRule(requirement,true,3).eligible).toBe(true);
  });
  it("keeps an empty level open and measures completion only within its assignment", () => {
    const assignment = { id: "mine", versionId: "aira", templateCode: "JOB-001", total: 0, completed: 0 };
    const levels = (total: number, completed: number) => buildParticipantLevels({ ...empty, jobs: [aira, nidus],
      assignments: [{ ...assignment, total, completed }] });
    expect(levels(0, 0)[1].status).toBe("Active");
    expect(levels(2, 1)[1]).toMatchObject({ status: "Active", progress: 50 });
    expect(levels(2, 2)[1]).toMatchObject({ status: "Completed", progress: 100 });
    expect(levels(2, 2)[2].assignment).toBeUndefined();
    const another = { ...assignment, id: "second", versionId: "new-version", total: 3, completed: 1 };
    expect(buildParticipantLevels({ ...empty, jobs: [aira], assignments: [assignment, another], selectedAssignmentId: "second" })[1])
      .toMatchObject({ assignment: { id: "second" }, progress: 33 });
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

  it("moves the map’s current flag through the published opportunities and stops at the last completed level", async () => {
    const applicant = { age: 24, education: "Graduate", location: "Kochi", minutes: 30, experience: "", consent: "accepted" };
    const setup = { niceJobsApplicant: applicant, niceJobsEarningPreferences: { reason: "Study costs", minutes: 30 },
      niceJobsOnboarding: { opportunityEcosystemCompletedAt: "2026-01-01T10:00:00Z", initialEarningPlanCompletedAt: "2026-01-01T11:00:00Z" } };
    const applications: Input["applications"] = [];
    const training: Input["training"] = [];
    vi.spyOn(applicationService, "opportunities").mockResolvedValue({ records: [aira, nidus], nextCursor: null });
    vi.spyOn(applicationService, "list").mockResolvedValue({ records: applications, nextCursor: null, hasMore: false });
    vi.spyOn(onboardingService, "list").mockResolvedValue({
      company: { id: "company", name: "Company", type: "COMPANY", status: "ACTIVE", company: { status: "ACTIVE" } },
      records: training, nextCursor: null,
    });
    const eligibility = vi.spyOn(applicationService, "levelEligibility").mockResolvedValue(evaluateLevelRule(requirement, false, 0));
    const profile = journeyProfile(JSON.stringify(setup));
    const read = () => readParticipantJourney("participant", profile, true, true, false);
    function accept(code: string, reference: string) {
      applications.push({ code, reference, title: code, status: "OFFER_ACCEPTED", updatedAt: new Date() } as Input["applications"][number]);
      training.push({ reference, status: "OJT", readinessStatus: "PENDING", orientation: { required: 1, completed: 1 },
        ojt: { required: 2, completed: 2 } } as Input["training"][number]);
    }
    try {
      const start = await readParticipantJourney("participant", journeyProfile(null), false, true, false);
      expect(start.active).toMatchObject({ id: "level-1", status: "Active", progress: 20 });
      const planned = await read();
      expect(planned.levels[0]).toMatchObject({ status: "Completed", progress: 100 });
      expect(planned.active).toMatchObject({ id: "level-2", status: "Available" });

      accept("JOB-001", "advisor");
      eligibility.mockResolvedValue(evaluateLevelRule(requirement, false, 3));
      expect((await read()).levels.slice(1, 3).map(level => level.status)).toEqual(["Active", "Locked"]);
      Object.assign(training[0], { status: "READY", readinessStatus: "READY" });
      eligibility.mockResolvedValue(evaluateLevelRule(requirement, true, 2));
      expect((await read()).active).toMatchObject({ id: "level-2", status: "Active" });
      eligibility.mockResolvedValue(evaluateLevelRule(requirement, true, 3));
      const unlocked = await read();
      expect(unlocked.levels[1]).toMatchObject({ status: "Completed", progress: 100 });
      expect(unlocked.active).toMatchObject({ id: "level-3", status: "Available" });
      expect(unlocked.active.application).toBeUndefined();

      accept("JOB-DCM", "mentor");
      expect((await read()).active).toMatchObject({ id: "level-3", status: "Active" });
      Object.assign(training[1], { status: "READY", readinessStatus: "READY" });
      const finished = await read();
      expect(finished.error).toBe(false);
      expect(finished.levels.map(level => level.status)).toEqual(["Completed", "Completed", "Completed", "Coming soon", "Coming soon"]);
      expect(finished.active).toMatchObject({ id: "level-3", status: "Completed", progress: 100 });
    } finally {
      vi.restoreAllMocks();
    }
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
