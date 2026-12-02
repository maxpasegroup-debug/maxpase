import { describe, expect, it } from "vitest";
import { participantCalendar } from "@client/lib/participant-calendar";
import { overviewLinks, overviewSection } from "@client/lib/overview-navigation";
import { isParticipantDashboardView } from "@client/lib/nicejobs-dashboard";
import { seedScenario } from "@demo/scenarios";
import { derive, applyCommand } from "@demo/engine";
import { demoProfile, recommendedMission } from "@demo/participant-activity";
import { participantNextStep } from "@server/services/nicejobs/daily-mentor";
import { journeyProfile } from "@server/services/nicejobs/journey-profile";

describe("the shared Today, Mentor and earning-plan action", () => {
  const base = "/sites/jobs/gateway";
  const profile = journeyProfile(null);
  it("resumes personal setup for a new participant and preserves an outstanding offer's priority", () => {
    expect(participantNextStep(base, { action: "explore", view: "opportunities" }, false, profile, null, false).href)
      .toBe("/sites/jobs/signup/about-you");
    const next = participantNextStep(base, { action: "offer", view: "my-applications", reference: "test-offer" }, false, profile, null, false);
    expect(next.href).toBe(base + "?view=my-applications&reference=test-offer");
    expect(next.planning).toBe(false);
  });
  it("links assigned work and training to their actual detail screens", () => {
    expect(participantNextStep(base, { action: "task", view: "my-work", anchor: "task-abc" }, true, profile, null, true).href)
      .toBe(base + "?view=mission-details&task=abc");
    expect(participantNextStep(base, { action: "train", view: "my-onboarding", reference: "training" }, true, profile, null, true).href)
      .toBe(base + "?view=mission-details&reference=training");
  });
});

describe("participant calendar and navigation", () => {
  it("places recorded work on the participant's civil day, including across month boundaries", () => {
    const entry = {id:"a",at:"2026-11-30T20:00:00Z",title:"PBA",kind:"Learning" as const,href:"/learn"};
    const days = participantCalendar(new Date("2026-12-01T12:00:00Z"), "Asia/Kolkata", [entry]);
    expect(days).toHaveLength(30);
    expect(days[29]).toEqual({day:"2026-12-01",entries:[entry]});
    expect(days[0].day).toBe("2026-11-02");
  });
  it("keeps all business screens and nested workflows inside the participant gateway", () => {
    for (const {key} of overviewLinks) expect(isParticipantDashboardView(key)).toBe(true);
    for (const view of ["level-details","mission-details","opportunity-agreement","notifications","worker-help","practice-room","monthly-review"]) {
      expect(isParticipantDashboardView(view)).toBe(true);
      expect(overviewSection(view)).toBeTruthy();
      expect(isParticipantDashboardView(view,{control:"boss"})).toBe(false);
    }
  });
});
describe("participant activity in Rahul's isolated session", () => {
  it("deduplicates support and chat retries and derives answers from that scenario", () => {
    let state = seedScenario("aira-one","2026-11");
    const support = {type:"contact-support" as const,key:"support-test",subject:"Test",message:"Where is my progress?"};
    const prompt = {type:"ask-mentor" as const,key:"q1",conversation:"chat1",question:"What are my verified earnings?"};
    for(const cmd of [support,support,prompt,prompt]) state=applyCommand(state,cmd);
    expect(state.experience?.requests).toHaveLength(1);
    expect(state.experience?.conversations?.[0].turns).toHaveLength(1);
    expect(state.experience?.conversations?.[0].turns[0].response).toContain("₹8,000");
    expect(seedScenario("new","2026-11").experience).toBeUndefined();
    const next = recommendedMission(derive(state));
    if (next) expect(["Available","In Progress"]).toContain(next.status);
  });
  it("uses real activity IDs and preserves profile preferences at monthly rollover", () => {
    let state = seedScenario("aira-one","2026-11");
    expect(() => applyCommand(state,{type:"notice-read",id:"missing",read:true})).toThrow();
    state=applyCommand(state,{type:"notice-read",id:state.admissions[0].id,read:true});
    state=applyCommand(state,{type:"save-profile",name:"Rahul",timezone:"Asia/Kolkata",language:"ml"});
    state=applyCommand(state,{type:"start-month",month:"2026-12"});
    expect(demoProfile(state).language).toBe("ml");
    expect(state.experience?.readNotices).toEqual([state.admissions[0].id]);
  });
});
