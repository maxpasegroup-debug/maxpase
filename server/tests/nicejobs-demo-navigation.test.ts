import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { missions } from "@demo/catalog";
import { applyCommand } from "@demo/engine";
import { defaultScenario, seedScenario, type ScenarioId } from "@demo/scenarios";
import { DemoJourney } from "@server/views/app/nicejobs/demo-journey";
import { DemoAdmissions } from "@server/views/app/nicejobs/demo-admissions";

vi.mock("@server/view-actions/ssr-function", () => ({ demoCommandAction: vi.fn() }));
vi.mock("@server/views/app/nicejobs/pba-demo", () => ({ PbaAdvisorIntake: () => null }));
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

  it("links every map level and opens all 13 AIRA missions and their tasks", () => {
    const map = page("journey-map");
    for (let i = 1; i <= 5; i++) {
      expect(map).toContain(base + "?view=level-details&amp;level=level-" + i);
    }
    const level = page("level-details", { level: "level-2" });
    const aira = missions.filter(m => m.levelId === "level-2");
    for (const mission of aira) {
      expect(level).toContain(base + "?view=mission-details&amp;mission=" + mission.id);
      const detail = page("mission-details", { mission: mission.id });
      for (const task of mission.tasks) {
        expect(detail).toContain(base + "?view=mission-details&amp;mission=" + mission.id + "&amp;task=" + task.id);
      }
    }
  });

  it("shows prerequisites on locked work and sends admission milestones to independent verification", () => {
    const locked = page("mission-details", { mission: "l3-m01", task: "l3-m01-t1" });
    expect(locked).toContain("Review the level unlock requirements");
    expect(locked).not.toContain('name="command"');
    const verify = page("mission-details", { mission: "l2-m12", task: "l2-m12-t1" });
    expect(verify).toContain(base + "?view=admission-tracker");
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
