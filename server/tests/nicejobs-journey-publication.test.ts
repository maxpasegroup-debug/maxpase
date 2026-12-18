import { moveJourneyJob } from "@client/lib/journey-job-placement";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { createFutureChapters, defaultChapters, defaultWelcome, futureChapters } from "@server/services/nicejobs/future-chapters";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { advisorTraining, createAdvisorTraining } from "@server/services/nicejobs/advisor-training";
import { ProgrammeManagement } from "@server/views/app/nicejobs/programme-management";

const { scope } = vi.hoisted(() => ({ scope: vi.fn() }));
vi.mock("@server/services/nicejobs/employee", () => ({createEmployeeService: () => ({internal:{boundary:scope}})}));
vi.mock("@server/services/nicejobs/control-panel", () => ({ niceJobsControlPanel: { programmes: vi.fn() } }));
vi.mock("@server/view-actions/ssr-function", () => ({ publishFutureChapters: vi.fn(), saveAdvisorTraining: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function fixture(allowed:boolean) {
  const requireAccess = vi.fn(async (key:string) => { if (key === "nicejobs.job.publish" && !allowed) throw new Error("Denied"); });
  scope.mockResolvedValue({company:{id:"co"},product:{division:{id:"division"}},ctx:{requireAccess,organizationIds:()=>["division"],decide:async () => ({allowed})}});
  const settings = { findFirst:vi.fn().mockResolvedValue(null),findUnique:vi.fn().mockResolvedValue(null),updateMany:vi.fn().mockResolvedValue({count:1}),create:vi.fn() };
  const versions = {findMany: vi.fn().mockResolvedValue([])};
  const audit = vi.fn();
  const db = {$transaction:vi.fn(async fn => fn({niceJobsVersion:versions,niceJobsPortalSetting:settings,auditEvent:{create:audit}}))} as unknown as PrismaClient;
  return {service:createFutureChapters(db),settings,audit,requireAccess,versions};
}
describe("future chapter publication",() => {
  it("swaps occupied levels, moves into an empty level and releases a job to Missions", () => {
    const initial = [null, "A/one", "A/two", null, null];
    const swapped = moveJourneyJob(initial, 1, "A/two");
    expect(swapped).toEqual([null, "A/two", "A/one", null, null]);
    const moved = moveJourneyJob(swapped, 4, "A/one");
    expect(moved).toEqual([null, "A/two", null, null, "A/one"]);
    expect(moveJourneyJob(moved, 1, null)).toEqual([null, null, null, null, "A/one"]);
    expect(initial).toEqual([null, "A/one", "A/two", null, null]);
  });
  it("shows all five levels and links published chapters even on an empty version history page", async () => {
    vi.mocked(niceJobsControlPanel.programmes).mockResolvedValueOnce({
      careerVisible: true, next: null, rows: [],
      opportunityChapters: [
        { code: "JOB-001", title: "Advisor field practice", role: "Academic Advisor", order: 20, versionId: "advisor" },
        { code: "JOB-DCM", title: "Mentor field practice", role: "Defence Career Mentor", order: 30, versionId: "mentor" },
      ],
    });
    vi.spyOn(futureChapters, "read").mockResolvedValueOnce({
      welcome: defaultWelcome, chapters: defaultChapters, canPublish: false, expected: null, jobChoices: undefined, levelJobs: undefined,
    });
    const html = renderToStaticMarkup(await ProgrammeManagement({
      userId: "director", realm: "jobs", base: "/sites/jobs/admin", query: { companyId: "co", after: "last" }, canReadVersions: true, canArrangeJourney: false,
    }));
    expect(html.match(/Level [1-5]/g)).toEqual(["Level 1", "Level 2", "Level 3", "Level 4", "Level 5"]);
    for (const version of ["advisor", "mentor"]) {
      expect(html).toContain('href="/sites/jobs/admin?view=templates&amp;companyId=co&amp;versionId=' + version + '&amp;section=setup"');
    }
  });
  it("opens the level editor for a publisher without exposing training records", async () => {
    vi.mocked(niceJobsControlPanel.programmes).mockClear();
    vi.spyOn(futureChapters, "read").mockResolvedValueOnce({
      welcome: defaultWelcome, chapters: defaultChapters, canPublish: true, expected: null, jobChoices: [], levelJobs: undefined,
    });
    const html = renderToStaticMarkup(await ProgrammeManagement({ userId: "publisher", realm: "jobs", base: "/admin",
      query: { arrange: "1" }, canReadVersions: false, canArrangeJourney: true }));
    expect(html).toMatch(/<details(?=[^>]*id="journey-levels")(?=[^>]*open="")/);
    expect(html).toContain("Publish journey levels");
    expect(html).not.toContain("Opportunity versions");
    expect(niceJobsControlPanel.programmes).not.toHaveBeenCalled();
  });
  it("lists levels per job and business area, including jobs without a level", async () => {
    const areas = [{ id: "east", name: "East" }, { id: "west", name: "West" }];
    scope.mockResolvedValue({ company: { id: "co" }, product: { id: "jobs" }, ctx: {
      nodes: areas.map(area => ({ ...area, type: "DIVISION", parentId: "co" })),
      organizationIds: (key: string) => key === "nicejobs.orientation.manage" ? ["east"] : ["east", "west"],
    } });
    const tx = {
      niceJobsVersion: { findMany: async () => [
        { title: "Academic Advisor", template: { code: "ADVISOR" }, areas: areas.map(a => ({ divisionId: a.id })) },
        { title: "Mentor", template: { code: "MENTOR" }, areas: [{ divisionId: "west" }] },
      ] },
      niceJobsApplication: { findMany: async () => [] },
      organization: { findMany: async () => areas },
      niceJobsJobJourneyLevel: { findMany: vi.fn().mockResolvedValue([
        { jobKey: "ADVISOR", divisionId: "east", position: 1, title: "Orientation", _count: { lessons: 2 } },
        { jobKey: "ADVISOR", divisionId: "west", position: 1, title: "Field practice", _count: { lessons: 1 } },
      ]) },
    };
    const service = createAdvisorTraining({ $transaction: (read: (db: typeof tx) => unknown) => read(tx) } as unknown as PrismaClient);
    vi.spyOn(advisorTraining, "levelsByJob").mockImplementationOnce(service.levelsByJob);
    vi.mocked(niceJobsControlPanel.programmes).mockResolvedValueOnce({ careerVisible: false, rows: [], next: null, opportunityChapters: [] });
    const html = renderToStaticMarkup(await ProgrammeManagement({ userId: "admin", realm: "jobs", base: "/admin",
      query: { companyId: "co", section: "job-levels" }, adminViews: ["training-management"], canReadVersions: true, canArrangeJourney: false }));
    expect(html).toContain("Training levels by job");
    expect(html).toMatch(/Academic Advisor levels in East[^<]*"><li><span>Level 1<\/span><strong>Orientation<\/strong><small>2 lessons/);
    expect(html).toMatch(/Academic Advisor levels in West[^<]*"><li><span>Level 1<\/span><strong>Field practice<\/strong><small>1 lesson/);
    expect(html).toMatch(/Mentor<\/h3>.*?No training levels yet\./);
    expect(html).toContain("divisionId=east&amp;section=job-levels&amp;lessonJob=ADVISOR&amp;lessonLevel=1");
    expect(html).toContain("divisionId=east&amp;section=job-levels&amp;lessonJob=ADVISOR&amp;lessonLevel=2");
    expect(html).not.toContain("divisionId=west&amp;section=job-levels&amp;lessonJob=");
    expect(tx.niceJobsJobJourneyLevel.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { divisionId: { in: ["east", "west"] }, jobKey: { in: ["ADVISOR", "MENTOR"] } }, orderBy: { position: "asc" },
    }));
  });
  it("publishes practice alone and updates only the selected lesson with authorized resources", async () => {
    const id = "840fd620-db3c-4851-8ba3-9ed7d05acb5f";
    const file = "451cfeb0-32fe-41c8-9bf2-7d3e1daa1275";
    const lesson = { id, materialIds: [], title: "Introductions", divisionId: "east", jobKey: "ADVISOR", instructions: "Write a greeting.", resources: [] };
    const area = { id: "east", name: "East", type: "DIVISION", parentId: "co" };
    scope.mockResolvedValue({ company: { id: "co" }, product: { id: "jobs" }, ctx: { nodes: [area], organizationIds: () => ["east"] } });
    const records = { create: vi.fn(), findMany: vi.fn().mockResolvedValue([lesson]), findFirst: vi.fn().mockResolvedValue(lesson),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }) };
    const tx = { niceJobsAdvisorLesson: records, niceJobsAdvisorPractice: { findMany: async () => [] },
      niceJobsVersion: { findMany: async () => [{ title: "Advisor", template: { code: "ADVISOR" }, areas: [{ divisionId: "east" }] }] },
      niceJobsApplication: { findMany: async () => [] }, organization: { findMany: async () => [area] } };
    const authorizeIn = vi.fn();
    const service = createAdvisorTraining({ $transaction: (run: (db: typeof tx) => unknown) => run(tx) } as unknown as PrismaClient,
      { authorizeIn } as unknown as Parameters<typeof createAdvisorTraining>[1]);
    await expect(service.publish("admin", { ...lesson, instructions: " " })).rejects.toThrow("Add a practice task or a lesson resource");
    await service.publish("admin", lesson);
    expect(records.create).toHaveBeenCalledWith({ data: { ...lesson, publication: "PUBLISHED", publishedAt: expect.any(Date), practiceTasks: [{ id: expect.any(String), prompt: lesson.instructions, submissionTypes: ["text"] }], authorId: "admin", jobTitle: "Advisor" } });
    const { revision } = (await service.management("admin")).lessons[0];
    const resources = [{ kind: "file", value: file, title: "Script" }];
    const update = { id, revision, instructions: "Write two greetings.", resources, jobKey: "OTHER", divisionId: "west" };
    await service.updateContent("admin", update);
    expect(authorizeIn).toHaveBeenCalledWith(tx, "admin", "east", file);
    expect(records.updateMany).toHaveBeenCalledWith({
      where: { id, divisionId: "east", title: lesson.title, materialIds: { equals: [] }, instructions: lesson.instructions, practiceTasks: { equals: expect.anything() }, resources: { equals: [] } },
      data: { materialIds: [], instructions: update.instructions, practiceTasks: [{ id: "legacy", prompt: update.instructions, submissionTypes: ["text"] }], resources },
    });
    await service.updateContent("admin", { ...update, instructions: lesson.instructions });
    expect(records.updateMany.mock.calls.at(-1)?.[0].where).not.toHaveProperty("attempts");
    records.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.updateContent("admin", update)).rejects.toThrow("lesson changed");
    await expect(service.updateContent("admin", { ...update, revision: "0".repeat(64) })).rejects.toThrow("lesson changed");
    records.findFirst.mockResolvedValueOnce(null);
    await expect(service.updateContent("viewer", update)).rejects.toThrow("cannot edit");
    expect(records.updateMany).toHaveBeenCalledTimes(3);
  });
  it("opens a lesson by job and preserves links to existing lesson groups", async () => {
    const props = { userId: "admin", realm: "jobs", base: "/admin", adminViews: ["training-management"], canReadVersions: false, canArrangeJourney: true };
    const levels = [{ divisionId: "east", jobKey: "ADVISOR", position: 2, title: "Outreach", _count: { lessons: 1 } }];
    async function render(query: Record<string, string>) {
      vi.spyOn(futureChapters, "read").mockResolvedValueOnce({ welcome: defaultWelcome, chapters: defaultChapters,
        levelJobs: [null, "ADVISOR", null, null, null], jobChoices: [{ key: "ADVISOR", id: "v1", title: "Advisor", template: { code: "ADVISOR" } }],
        expected: null, canPublish: true });
      vi.spyOn(advisorTraining, "levelsByJob").mockResolvedValueOnce([
        { key: "ADVISOR", title: "Advisor", materials: [], areas: [{ id: "east", name: "East", canManage: true, levels }] },
      ]);
      return renderToStaticMarkup(await ProgrammeManagement({ ...props, query }));
    }
    const overview = await render({});
    expect(overview).toContain('lessonJob=ADVISOR"');
    expect(overview).not.toContain("Assign job to add lessons");
    const direct = await render({ lessonJob: "ADVISOR" });
    expect(direct).toContain("Add job lesson");
    for (const action of ["Add practice task", "Attach a file", "Add reading", "Add resource link"]) expect(direct).toContain(action);
    expect(direct).toContain('name="jobKey" value="ADVISOR"');
    const editor = await render({ lessonJob: "ADVISOR", lessonLevel: "2" });
    expect(editor).toContain("Add lesson to level 2");
    expect(editor).toContain('name="jobKey" value="ADVISOR"');
    expect(editor).toContain('name="journeyLevel" value="2"');
    expect(editor).toContain('name="divisionId" value="east"');
    expect(editor).toContain("Outreach");
    expect(editor).not.toContain("General training");
    expect(editor).not.toContain('name="newLevelTitle"');
    expect(await render({ lessonJob: "ADVISOR", lessonLevel: "3" })).toContain('name="newLevelTitle"');
    expect(await render({ lessonJob: "UNAVAILABLE", lessonLevel: "1" })).not.toContain('name="operation" value="publish"');
  });
  it("keeps version details, editing actions and pagination in the selected workspace", async () => {
    vi.mocked(niceJobsControlPanel.programmes).mockResolvedValueOnce({
      careerVisible: true, opportunityChapters: [], next: "v2",
      rows: [{
        id: "v2", code: "ADVISOR", title: "Advisor", number: 2, status: "DRAFT", draft: true, journey: undefined,
        lessons: 1, activities: 3, modules: 1, stages: 1, curriculum: false, curriculumIssues: null,
        readiness: false, durationDays: null, stageTitles: [],
      }],
    });
    vi.spyOn(futureChapters, "read").mockResolvedValueOnce({
      welcome: defaultWelcome, chapters: defaultChapters, canPublish: true, expected: null, jobChoices: [], levelJobs: undefined,
    });
    const html = renderToStaticMarkup(await ProgrammeManagement({
      userId: "director", realm: "jobs", base: "/sites/jobs/admin", query: { companyId: "co", section: "versions" },
      canReadVersions: true, canArrangeJourney: true,
    }));
    expect(html).toContain("Entry requirements");
    expect(html).toContain("1 orientation lesson");
    expect(html).toContain("3 training activities");
    expect(html).toContain("editor=opportunity-setup#opportunity-setup");
    expect(html).toContain("editor=training-setup#training-setup");
    expect(html).toContain("companyId=co&amp;section=versions&amp;after=v2");
    expect(html).not.toContain("Publish journey levels");
  });
  it("reads two coming-soon teasers without granting publication rights",async () => {
    const f=fixture(false);
    expect(await f.service.read("candidate")).toMatchObject({chapters:defaultChapters,canPublish:false});
    await expect(f.service.publish("candidate",{expected:null,chapters:defaultChapters})).rejects.toThrow("Denied");
    expect(f.settings.create).not.toHaveBeenCalled();
  });
  it("validates selectable jobs and saves all five level assignments atomically", async () => {
    const f=fixture(true);
    const config={expected:null, chapters:defaultChapters, levelJobs:["CUSTOM", null, null, null, null]};
    await expect(f.service.publish("publisher", config)).rejects.toThrow("unavailable");
    await expect(f.service.publish("publisher", {...config,levelJobs:["CUSTOM","CUSTOM",null,null,null]})).rejects.toThrow("different job");
    expect(f.settings.create).not.toHaveBeenCalled();
    f.versions.findMany.mockResolvedValue([{template:{code:"CUSTOM"},id:"v1",title:"Field work"}]);
    await f.service.publish("publisher", config);
    const saved = f.settings.create.mock.calls[0][0].data;
    expect(JSON.parse(saved.futureChapters).levelJobs).toEqual(config.levelJobs);
    f.settings.findFirst.mockResolvedValue({...saved,updatedAt:new Date()});
    expect((await f.service.read("participant")).levelJobs).toEqual(config.levelJobs);
  });
  it("reorders a growing catalog while preserving assignments outside the publisher’s business areas", async () => {
    const f = fixture(true);
    const codes = Array.from({length:7}, (_,i) => "ROLE-" + i);
    f.versions.findMany.mockResolvedValue(codes.map(code => ({ template:{code}, id:code, title:code })));
    const previous = { welcome: defaultWelcome, chapters: defaultChapters, levelJobs:[null, codes[0], "ANOTHER-AREA"] };
    const updatedAt = new Date();
    f.settings.findUnique.mockResolvedValue({ companyId:"co", updatedAt, futureChapters:JSON.stringify(previous) });
    const jobOrder = [...codes].reverse();
    await f.service.publish("publisher", { expected:updatedAt.toISOString(), jobOrder });
    const saved = JSON.parse(f.settings.updateMany.mock.calls[0][0].data.futureChapters);
    expect(saved.levelJobs).toEqual([jobOrder[0], "ANOTHER-AREA", ...jobOrder.slice(1)]);
    expect(saved.setupCredit).toBe(true);
    await expect(f.service.publish("publisher", { expected:updatedAt.toISOString(), jobOrder:[...codes,"UNKNOWN"] })).rejects.toThrow("Reload");
  });
  it("keeps lesson limits attached to jobs across moves and preserves other areas", async () => {
    const f = fixture(true);
    f.versions.findMany.mockResolvedValue(["ADVISOR", "TUTOR"].map(code => ({ template: { code }, id: code, title: code })));
    const updatedAt = new Date();
    const previous = { welcome: defaultWelcome, chapters: defaultChapters, levelJobs: ["ADVISOR", "TUTOR", "OTHER"],
      lessonDays: { ADVISOR: 2, TUTOR: 5, OTHER: 3 } };
    f.settings.findUnique.mockResolvedValue({ companyId: "co", updatedAt, futureChapters: JSON.stringify(previous) });
    const input = { expected: updatedAt.toISOString(), jobOrder: ["TUTOR", "ADVISOR"] };
    for (const limits of [[7], [0, 1], [-1, 1], [1.5, 3]]) {
      await expect(f.service.publish("publisher", { ...input, limits })).rejects.toThrow();
    }
    await f.service.publish("publisher", { ...input, limits: [7, null] });
    expect(JSON.parse(f.settings.updateMany.mock.calls[0][0].data.futureChapters)).toMatchObject({
      levelJobs: ["TUTOR", "ADVISOR", "OTHER"], lessonDays: { TUTOR: 7, OTHER: 3 },
    });
    expect(JSON.parse(f.settings.updateMany.mock.calls[0][0].data.futureChapters).lessonDays.ADVISOR).toBeUndefined();
  });
  it("persists and audits only editorial fields and rejects a stale revision",async () => {
    const f=fixture(true), input={expected:null,chapters:defaultChapters};
    await f.service.publish("publisher",input);
    expect(f.requireAccess).toHaveBeenCalledWith("nicejobs.job.publish",{organizationId:"division"});
    expect(f.settings.create).toHaveBeenCalledWith({data:{id:"nice-jobs",companyId:"co",updatedByUserId:"publisher",futureChapters:JSON.stringify(defaultChapters)}});
    expect(f.audit).toHaveBeenCalledTimes(1);
    f.settings.findUnique.mockResolvedValue({companyId:"co",updatedAt:new Date(),futureChapters:null});
    await expect(f.service.publish("publisher",input)).rejects.toThrow("Reload");
    await expect(f.service.publish("publisher",{...input,chapters:[{...defaultChapters[0],payout:100},defaultChapters[1]]})).rejects.toThrow();
    expect(f.audit).toHaveBeenCalledTimes(1);
  });
});
