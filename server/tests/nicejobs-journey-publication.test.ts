import { moveJourneyJob } from "@client/lib/journey-job-placement";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { createFutureChapters, defaultChapters, defaultWelcome, futureChapters } from "@server/services/nicejobs/future-chapters";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { ProgrammeManagement } from "@server/views/app/nicejobs/programme-management";

const { scope } = vi.hoisted(() => ({ scope: vi.fn() }));
vi.mock("@server/services/nicejobs/employee", () => ({createEmployeeService: () => ({internal:{boundary:scope}})}));
vi.mock("@server/services/nicejobs/control-panel", () => ({ niceJobsControlPanel: { programmes: vi.fn() } }));
vi.mock("@server/view-actions/ssr-function", () => ({ publishFutureChapters: vi.fn() }));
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
