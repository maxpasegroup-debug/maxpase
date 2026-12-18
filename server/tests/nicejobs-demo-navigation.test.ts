import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { missions } from "@demo/catalog";
import { applyCommand } from "@demo/engine";
import { defaultScenario, seedScenario, type ScenarioId } from "@demo/scenarios";
import { DemoJourney } from "@server/views/app/nicejobs/demo-journey";
import { DemoShareResources } from "@server/views/app/nicejobs/demo-opportunity-hub";
import { DemoAdmissions } from "@server/views/app/nicejobs/demo-admissions";

vi.mock("@server/view-actions/ssr-function", () => ({ demoCommandAction: vi.fn() }));
vi.mock("@server/views/app/nicejobs/pba-demo", () => ({ PbaAdvisorIntake: () => null, PbaDemoShare: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));

const base = "/sites/jobs/gateway";
function page(view: string, query: Record<string, string> = {}, scenario: ScenarioId = defaultScenario) {
  return renderToStaticMarkup(createElement(DemoJourney, { base, view, query, revision: 1, state: seedScenario(scenario) }));
}

describe("Rahul’s journey navigation", () => {
  it("preserves the enquiry search and filters across opening, editing and returning", () => {
    const state = applyCommand(seedScenario(), { type: "create-enquiry", opportunityId: "aira", requestId: "tracker-test",
      learner: "Test Learner", question: "When does the course start?", agreedContact: "Friday follow-up", consent: true });
    const enquiry = state.enquiries.find(row => row.learner === "Test Learner")!;
    const filters = { filter: "active", stage: "New", opportunity: "aira", search: "Test Learner" };
    const resultHref = base + "?" + new URLSearchParams({ view: "admission-tracker", ...filters });
    const detailHref = resultHref + "&enquiry=" + encodeURIComponent(enquiry.id);
    const render = (query: Record<string, string>) => renderToStaticMarkup(createElement(DemoAdmissions,
      { base, view: "admission-tracker", state, revision: 1, query })).replaceAll("&amp;", "&");
    expect(render(filters)).toContain('href="' + detailHref + '"');
    const detail = render({ ...filters, enquiry: enquiry.id });
    expect(detail).toContain('href="' + resultHref + '"');
    expect(detail).toContain('value="' + detailHref + '"');
  });

  it("connects the orientation profile and prefills the current target in the planning-note form", () => {
    const profile = page("mission-details", { mission: "l1-m02", task: "l1-m02-t1" });
    expect(profile).toContain(base + "?view=worker-profile");
    let state = seedScenario("new");
    state = applyCommand(state, { type: "complete-task", taskId: "l1-m01-t1" });
    state = applyCommand(state, { type: "complete-task", taskId: "l1-m02-t1", answer: "Rahul is available on Saturday mornings." });
    state = applyCommand(state, { type: "set-target", target: 37000 });
    state = applyCommand(state, { type: "start-task", taskId: "l1-m03-t1" });
    const markup = renderToStaticMarkup(createElement(DemoJourney, { base, view: "mission-details", revision: 2, state,
      query: { mission: "l1-m03", task: "l1-m03-t1" } }));
    const form = markup.match(/<form\b[^>]*>[\s\S]*?<\/form>/g)?.find(tag => tag.includes('name="target"'));
    expect(form).toContain('value="37000"');
    expect(form).toContain('name="answer"');
    expect(form?.match(/type="submit"/g)).toHaveLength(1);
  });

  it("lets a participant manage leads and share materials only for unlocked jobs before assignment", () => {
    const state = seedScenario("orientation-complete");
    const create = { type: "create-enquiry", opportunityId: "aira", requestId: "lead-test",
      learner: "Example Learner", question: "What is the course duration?", agreedContact: "Tuesday afternoon", consent: true } as const;
    expect(state).not.toHaveProperty("assignments");
    expect(() => applyCommand(state, { ...create, opportunityId: "nidus" })).toThrow(/Unlock/);
    const withLead = applyCommand(state, create);
    const enquiryId = withLead.enquiries.at(-1)!.id;
    const edited = applyCommand(withLead, { type: "edit-enquiry", enquiryId, question: create.question,
      agreedContact: "Friday", stage: "Contacted", followupAt: "2026-12-20T10:00" });
    expect(edited).not.toHaveProperty("assignments");
    const render = (tool: string, job: string) => renderToStaticMarkup(createElement(tool === "level-leads" ? DemoAdmissions : DemoShareResources,
      { base, state: edited, revision: 1, view: tool, query: { job, tool, opportunity: "nidus" } })).replaceAll("&amp;", "&");
    const leads = render("level-leads", "JOB-001");
    expect(leads).toContain("Example Learner");
    expect(leads).toContain("Contacted");
    expect(leads).toContain("view=level-details&job=JOB-001&tool=level-leads");
    expect(leads).toContain("Save lead");
    expect(render("level-leads", "JOB-DCM")).not.toContain("Save lead");
    const kit = render("share-resources", "JOB-001");
    expect(kit).toContain("introduction message");
    expect(kit).not.toContain("Nidus Academy");
    expect(render("share-resources", "JOB-DCM")).not.toContain("introduction message");
  });

  it("opens the first lesson from an unlocked job before an assignment", () => {
    const html = page("level-details", { level: "level-2" }, "orientation-complete");
    expect(html).toContain("Job details");
    expect(html).toContain("Start lessons");
    expect(html).not.toMatch(/accept.*assignment|my-applications|opportunity-agreement|agree to terms/i);
    expect(html).toContain("?view=level-details&amp;job=JOB-001&amp;mission=l2-m01&amp;task=l2-m01-t1");
    expect(html).not.toMatch(/id="job-lessons"|Record enquiries/);
    const list = page("level-details", { job: "JOB-001", tool: "lessons" }, "orientation-complete");
    expect(list).toContain("Record enquiries");
    expect(list).not.toContain('id="job-details"');
    expect(html).not.toMatch(/Practical training|Training resources|#job-resources|#level-small-jobs/);
  });

  it("keeps lessons and training resources in their own unlocked job", () => {
    const first = page("level-details", { job: "JOB-001" }, "orientation-complete");
    const locked = page("level-details", { job: "JOB-DCM", tool: "lessons" }, "orientation-complete");
    expect(locked).toContain("Unlock this level");
    expect(locked).not.toMatch(/id="job-tools"|tool=level-leads|tool=share-resources/);
    expect(first).not.toMatch(/My Missions|My Training|Level missions|view=training-resources|view=mission-details/);
    expect(first).not.toContain('id="job-resources"');
    const lesson = page("level-details", { job: "JOB-001", mission: "l2-m01" }, "orientation-complete");
    expect(lesson).toContain("Lesson resources");
    expect(lesson).toContain("Academic Advisor briefing");
    expect(lesson).not.toMatch(/PBA conversation notes|Defence Career Mentor briefing|Job resources/);
    const rehearsal = page("level-details", { job: "JOB-001", mission: "l2-m04" }, "both-active");
    expect(rehearsal).toContain("Rehearse with Meera");
    expect(rehearsal).toContain("PBA conversation notes");
    const task = page("level-details", { job: "JOB-001", mission: "l2-m04", task: "l2-m04-t1" }, "both-active");
    expect(task).toContain('href="' + base + '?view=level-details&amp;job=JOB-001&amp;mission=l2-m04"');
    expect(task).toContain("PBA conversation notes");
    const resource = missions.find(row => row.id === "l2-m01")!.resourceIds[0];
    expect(first).not.toContain("job=JOB-001&amp;resource=" + resource);
    const detail = page("level-details", { job: "JOB-001", resource }, "orientation-complete");
    expect(detail).toContain("job=JOB-001&amp;mission=l2-m01");
    expect(detail).not.toContain("job=JOB-DCM");
    expect(page("level-details", { job: "JOB-DCM", resource }, "orientation-complete")).toContain("unavailable for this level");
    const wrongJob = page("level-details", { job: "JOB-001", mission: "l3-m01" }, "orientation-complete");
    expect(wrongJob).toContain("Your Levels");
    expect(wrongJob).not.toContain('name="command"');
  });

  it("opens the selected demo job’s schedule without showing lessons or exposing locked levels", () => {
    const schedule = page("live-sessions", { job: "JOB-001", tool: "live-sessions" }, "orientation-complete");
    expect(schedule).toContain("No upcoming sessions");
    expect(schedule).not.toContain('id="job-lessons"');
    const locked = page("live-sessions", { job: "JOB-DCM", tool: "live-sessions" }, "orientation-complete");
    expect(locked).toContain("Unlock this level");
    expect(locked).not.toMatch(/id="job-tools"|Join online/);
  });

  it("links every map level and opens all AIRA missions and their tasks", () => {
    const map = page("journey-map");
    expect(map).toContain("Your Levels");
    expect(map).not.toMatch(/Workspace tools|My Leads|Marketing Kit|tool=level-leads|tool=share-resources/);
    for (const job of ["JOB-001", "JOB-DCM"]) expect(map).toContain(base + "?view=level-details&amp;job=" + job);
    expect(map).not.toContain("Welcome to NICEJOBS");
    const level = page("level-details", { level: "level-2" });
    expect(level).not.toMatch(/Get Help|worker-help|Job tools/);
    for (const label of ["Live Sessions", "My Leads", "Marketing Kit"]) {
      expect(level.split(label)).toHaveLength(2);
      expect(level.indexOf(label)).toBeLessThan(level.indexOf('id="job-details"'));
    }
    for (const tool of ["job-details", "lessons", "live-sessions", "level-leads", "share-resources"]) {
      expect(level).toContain(base + "?view=level-details&amp;job=JOB-001&amp;tool=" + tool);
    }
    expect(level).not.toContain('id="job-lessons"');
    const lessons = page("level-details", { job: "JOB-001", tool: "lessons" });
    expect(lessons).not.toContain('id="job-details"');
    expect(lessons).toContain('id="job-lessons"');
    const aira = missions.filter(m => m.levelId === "level-2");
    for (const mission of aira) {
      expect(lessons).toContain(base + "?view=level-details&amp;job=JOB-001&amp;mission=" + mission.id);
      const detail = page("mission-details", { mission: mission.id });
      for (const task of mission.tasks) {
        expect(detail).toContain(base + "?view=level-details&amp;job=JOB-001&amp;mission=" + mission.id + "&amp;task=" + task.id);
      }
    }
  });

  it("shows prerequisites on locked work and sends admission milestones to independent verification", () => {
    const locked = page("mission-details", { mission: "l3-m01", task: "l3-m01-t1" });
    expect(locked).toContain("Review the level unlock requirements");
    expect(locked).not.toContain('name="command"');
    const verify = page("mission-details", { mission: "l2-m12", task: "l2-m12-t1" });
    expect(verify).toContain(base + "?view=level-details&amp;job=JOB-001&amp;tool=level-leads");
    expect(verify).not.toContain('name="command"');
  });

  it("renders the local orientation media and keeps future chapters configurable teasers", () => {
    const intro = page("mission-details", { mission: "l1-m01", task: "l1-m01-t1" }, "new");
    expect(intro).toContain(base + "/demo-media/welcome.mp4");
    expect(intro).toContain(base + "/demo-media/welcome.vtt");
    for (const level of ["level-4", "level-5"]) {
      const preview = page("level-details", { level });
      expect(preview).toContain("Coming Soon");
      expect(preview).not.toContain("Open assignment task");
    }
  });
});
