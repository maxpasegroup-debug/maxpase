import { describe, expect, it } from "vitest";
import { levels, missions, participant, quizzes, tasks } from "../../seed-data/nicejobs/catalog";
import { applyCommand, DemoRuleError, derive, unlockedDemoJobs, monthSummary, nextMonth, type DemoState } from "../../seed-data/nicejobs/engine";
import { incentivePolicy, incentiveTable, incentiveTotal } from "../../seed-data/nicejobs/policy";
import { defaultScenario, scenarios, seedScenario } from "../../seed-data/nicejobs/scenarios";

function verifyNext(state: DemoState) {
  const pending = state.admissions.find(row => row.status === "pending")!;
  return applyCommand(state, { type: "verify-admission", admissionId: pending.id });
}
function missionStatus(state: DemoState, id: string) {
  return derive(state).missions.find(mission => mission.id === id)!;
}

describe("Rahul’s isolated opportunity journey", () => {
  it("replays all twelve deterministic scenarios and switches back to a clean Rahul baseline", () => {
    const five = seedScenario("five-verified");
    expect(derive(five).monthly).toMatchObject({ target: 50000, earned: 50000, verifiedAdmissions: 5 });
    expect(five.admissions.filter(row => row.status === "pending")).toHaveLength(1);
    expect(scenarios).toHaveLength(12);
    for (const { id } of scenarios) {
      const state = seedScenario(id, "2027-12");
      expect(state.scenarioId).toBe(id);
      expect(JSON.parse(JSON.stringify(state))).toEqual(seedScenario(id, "2027-12"));
      expect(state.participantId).toBe(participant.id);
      expect(derive(state).missions).toHaveLength(28);
    }
    const original = seedScenario(defaultScenario);
    verifyNext(original);
    const fresh = seedScenario(defaultScenario);
    expect(fresh).toEqual(original);
    expect(derive(fresh)).toMatchObject({ currentLevel: 2, remainingToUnlock: 2, monthly: { earned: 8000, target: 50000, verifiedAdmissions: 1 } });
    expect(derive(seedScenario("new")).currentLevel).toBe(1);
  });

  it("checks mission prerequisites, task ordering, required training and answer validation", () => {
    const state = seedScenario("aira-training");
    const training = missionStatus(state, "l2-m03");
    expect(training.status).toBe("In Progress");
    expect(training.tasks.map(row => row.status)).toEqual(["In Progress", "Locked"]);
    expect(() => applyCommand(state, { type: "complete-task", taskId: "l2-m06-t1", answer: "accept" })).toThrow(DemoRuleError);
    const reading = applyCommand(state, { type: "complete-task", taskId: training.tasks[0].id });
    expect(missionStatus(reading, "l2-m03").progress).toBe(50);
    expect(() => applyCommand(reading, { type: "complete-task", taskId: training.tasks[1].id, answer: "invalid" })).toThrow(/quiz/);
    const answer = String(quizzes.find(q => q.id === training.tasks[1].quizId)!.correctIndex);
    const trained = applyCommand(reading, { type: "complete-task", taskId: training.tasks[1].id, answer });
    expect(missionStatus(trained, "l2-m03")).toMatchObject({ status: "Completed", progress: 100, completedAt: trained.clock });
    expect(missionStatus(trained, "l2-m05").status).toBe("Available");
    expect(applyCommand(trained, { type: "complete-task", taskId: training.tasks[1].id, answer })).toBe(trained);
    expect(() => applyCommand(seedScenario("new"), { type: "complete-task", taskId: "l2-m01-t1" })).toThrow(/prerequisites/);
  });

  it("saves the orientation planning note and monthly target together, or keeps both unchanged", () => {
    const watched = applyCommand(seedScenario("new"), { type: "complete-task", taskId: "l1-m01-t1" });
    const ready = applyCommand(watched, { type: "complete-task", taskId: "l1-m02-t1", answer: "Rahul is available after school on weekdays." });
    const plan = { type: "complete-task", taskId: "l1-m03-t1", answer: "I will follow up on counselling requests every Thursday.", target: 32000 } as const;
    expect(() => applyCommand(ready, { ...plan, answer: "short" })).toThrow(/response/);
    expect(() => applyCommand(ready, { ...plan, target: 3.5 })).toThrow(/whole-rupee/);
    expect(() => applyCommand(watched, { ...plan, taskId: "l1-m02-t1" })).toThrow(/planning activity/);
    expect(monthSummary(ready).target).toBe(50000);
    expect(ready.taskProgress[plan.taskId]).toBeUndefined();
    const saved = applyCommand(ready, plan);
    expect(saved.taskProgress[plan.taskId]).toMatchObject({ answer: plan.answer, completedAt: saved.clock });
    expect(monthSummary(saved).target).toBe(32000);
    expect(applyCommand(saved, { ...plan, target: 12345 })).toBe(saved);
  });

  it("only counts independent verified evidence; optional activities do not block level 3", () => {
    const state = seedScenario("aira-two");
    expect(missionStatus(state, "l2-m13").status).toBe("Pending Verification");
    expect(() => applyCommand(state, { type: "complete-task", taskId: "l2-m13-t1" })).toThrow(/verified/);
    expect(() => applyCommand(state, { type: "submit-admission", opportunityId: "nidus", requestId: "early" })).toThrow(/Unlock/);
    const unlocked = verifyNext(state);
    expect(unlocked.levelCompletions["level-2"]).toBe(unlocked.clock);
    expect(derive(unlocked).levels[2].status).toBe("Available");
    expect(missionStatus(unlocked, "l2-m04").status).toBe("Available");
    expect(missionStatus(unlocked, "l3-m01").status).toBe("Available");
    expect(missionStatus(unlocked, "l3-m08").status).toBe("Locked");
    expect(unlockedDemoJobs(unlocked).map(job => job.id)).toEqual(["aira", "nidus"]);
    expect(derive(seedScenario("both-active")).levels[2].status).toBe("Active");
    expect(derive(unlocked).levels.slice(3).map(l => l.status)).toEqual(["Coming Soon", "Coming Soon"]);
  });

  it("requires mandatory readiness even when an imported fixture has three eligible admissions", () => {
    const seeded = seedScenario("aira-three");
    delete seeded.levelCompletions["level-2"];
    delete seeded.taskProgress["l2-m05-t1"];
    const view = derive(seeded);
    expect(view.airaAdmissions).toBe(3);
    expect(view.levels[2].status).toBe("Locked");
    expect(view.missions.find(m => m.id === "l2-m08")!.status).toBe("Locked");
  });

  it("uses catalog publication and permanent progress to determine each future chapter's availability", () => {
    const trained = seedScenario("both-active");
    const complete = seedScenario("target-achieved");
    expect(derive(complete).currentLevel).toBe(3);
    expect(derive(complete).levels.slice(3).map(level => level.status)).toEqual(["Coming Soon", "Coming Soon"]);

    const preview = levels.map(level => level.id === "level-4" ? { ...level, publication: "published" as const } : level);
    expect(derive(trained, preview).levels[3].status).toBe("Locked");
    expect(derive(complete, preview)).toMatchObject({ currentLevel: 4 });
    expect(derive(complete, preview).levels.slice(3).map(level => level.status)).toEqual(["Active", "Coming Soon"]);

    const published = levels.map(level => ({ ...level, publication: "published" as const }));
    expect(derive(complete, published).levels[4].status).toBe("Locked");
    const saved = { ...complete, levelCompletions: { ...complete.levelCompletions, "level-4": complete.clock } };
    expect(derive(saved, published).currentLevel).toBe(5);
    expect(derive(saved, published).levels.slice(3).map(level => level.status)).toEqual(["Completed", "Active"]);
  });

  it("ignores duplicate, ineligible, unassigned and unlinked records; replays are idempotent", () => {
    const state = seedScenario("aira-one");
    const verified = state.admissions.find(a => a.status === "verified")!;
    const pending = state.admissions.find(a => a.status === "pending")!;
    expect(applyCommand(state, { type: "submit-admission", opportunityId: "aira", requestId: "counselling-followup" })).toBe(state);
    expect(applyCommand(state, { type: "verify-admission", admissionId: verified.id })).toBe(state);
    state.admissions.push({ ...verified, id: "duplicate-evidence" }, { ...verified, id: "wrong-scope", opportunityId: "nidus" },
      { ...verified, id: "missing-link", applicationId: "missing" });
    pending.eligible = false;
    expect(monthSummary(state)).toMatchObject({ verifiedAdmissions: 1, earned: 8000, pendingAdmissions: 0, pendingEstimate: 0 });
    expect(() => applyCommand(state, { type: "verify-admission", admissionId: pending.id })).toThrow(/verification requirements/);
  });

  it("keeps enquirer, learner application and verification references linked across repeated operations", () => {
    let state = seedScenario("aira-one");
    state = applyCommand(state, { type: "complete-task", taskId: "l2-m08-t1" });
    expect(applyCommand(state, { type: "complete-task", taskId: "l2-m08-t1" })).toBe(state);
    const enquiry = state.enquiries.at(-1)!;
    state = applyCommand(state, { type: "complete-task", taskId: "l2-m10-t1" });
    const application = state.applications.at(-1)!;
    expect(application.enquiryId).toBe(enquiry.id);
    state = applyCommand(state, { type: "submit-admission", opportunityId: "aira", requestId: "case-test" });
    const admission = state.admissions.at(-1)!;
    expect(admission.applicationId).toBe(application.id);
    const reviewed = applyCommand(state, { type: "verify-admission", admissionId: admission.id });
    expect(reviewed.admissions.at(-1)).toMatchObject({ verifiedAt: reviewed.clock, verifiedBy: "Demo admissions desk" });
  });

  it("preserves historical earning cycles, training, and unlocked jobs when a missed target rolls over", () => {
    const four = verifyNext(seedScenario("both-active"));
    expect(monthSummary(four)).toMatchObject({ verifiedAdmissions: 4, earned: 36000, target: 50000 });
    const next = applyCommand(four, { type: "start-month", month: nextMonth(four.month) });
    expect(monthSummary(next)).toMatchObject({ verifiedAdmissions: 0, earned: 0, target: 50000 });
    expect(monthSummary(next, four.month)).toEqual(monthSummary(four));
    expect(unlockedDemoJobs(next)).toEqual(unlockedDemoJobs(four));
    expect(next.taskProgress).toEqual(four.taskProgress);
    expect(next.levelCompletions).toEqual(four.levelCompletions);
    expect(applyCommand(next, { type: "start-month", month: next.month })).toBe(next);
    expect(() => applyCommand(next, { type: "start-month", month: "2027-09" })).toThrow(DemoRuleError);
  });

  it("classifies admissions by verification month and preserves the participant's chosen next target", () => {
    const one = applyCommand(seedScenario("aira-one", "2027-12"), { type: "set-target", target: 61000 });
    const rolled = applyCommand(one, { type: "start-month", month: "2028-01" });
    const two = verifyNext(rolled);
    expect(monthSummary(two)).toMatchObject({ target: 61000, verifiedAdmissions: 1, earned: 8000 });
    expect(monthSummary(two, "2027-12").earned).toBe(8000);
    expect(derive(two).airaAdmissions).toBe(2);
    expect(() => applyCommand(two, { type: "set-target", target: 3.75 })).toThrow(DemoRuleError);
  });

  it("uses cumulative retroactive monthly tiers shared by both opportunities and separates pending estimates", () => {
    const table = incentiveTable();
    expect(table.map(row => row.total)).toEqual([8000, 16000, 24000, 36000, 50000, 60000, 70000, 80000, 90000, 100000]);
    expect(incentiveTotal(0)).toBe(0);
    expect(incentiveTotal(12)).toBe(100000);
    expect(incentiveTotal(4, { ...incentivePolicy, tiers: [{ minimum: 1, rate: 20 }] })).toBe(80);
    const both = seedScenario("both-active");
    expect(monthSummary(both)).toMatchObject({ earned: 24000, pendingEstimate: 12000 });
    const four = verifyNext(both);
    expect(derive(four)).toMatchObject({ airaAdmissions: 3, nidusAdmissions: 1, monthly: { earned: 36000, pendingEstimate: 0 } });
    expect(derive(seedScenario("target-achieved"))).toMatchObject({ airaAdmissions: 3, nidusAdmissions: 2, monthly: { earned: 50000 } });
    const rollover = seedScenario("new-month");
    expect(monthSummary(rollover)).toMatchObject({ earned: 0, verifiedAdmissions: 0, pendingEstimate: 0 });
    expect(monthSummary(rollover, rollover.cycles[0].month).earned).toBe(50000);
  });

  it("keeps deterministic mission and task IDs unique across every configured level", () => {
    expect(new Set(tasks.map(t => t.id)).size).toBe(tasks.length);
    expect([1, 2, 3, 4, 5].map(n => missions.filter(m => m.levelId === "level-" + n).length)).toEqual([5, 12, 11, 0, 0]);
    expect(new Set(tasks.map(t => t.type)).size).toBe(8);
  });
});
