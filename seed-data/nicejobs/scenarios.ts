import { missions, quizzes, type DemoTask } from "./catalog";
import { applyCommand, blankState, DemoRuleError, nextMonth, type DemoState } from "./engine";
import type { DemoOpportunityId } from "./policy";

export const scenarios = [
  { id: "new", label: "Newly registered participant" },
  { id: "onboarded", label: "Onboarding completed" },
  { id: "orientation-complete", label: "Level 1 completed" },
  { id: "aira-training", label: "Level 2 training in progress" },
  { id: "aira-one", label: "Level 2 · 1 verified admission" },
  { id: "aira-two", label: "Level 2 · 2 verified admissions" },
  { id: "aira-three", label: "Level 2 · 3 verified admissions" },
  { id: "nidus-unlocked", label: "Level 3 unlocked" },
  { id: "both-active", label: "Both opportunities active" },
  { id: "five-verified", label: "Five verified admissions" },
  { id: "target-achieved", label: "Monthly earning target achieved" },
  { id: "new-month", label: "New month started" }
] as const;
export type ScenarioId = typeof scenarios[number]["id"];
export const defaultScenario: ScenarioId = "aira-one";

function sampleAnswer(task: DemoTask) {
  if (task.type === "complete-quiz") return String(quizzes.find(q => q.id === task.quizId)!.correctIndex);
  if (task.type === "accept-agreement") return "accept";
  if (task.type === "submit-activity") {
    const notes: Record<string, string> = {
      "l1-m02": "I study during the day and can follow up on learner enquiries on Tuesday and Thursday evenings.",
      "l1-m03": "Each Thursday I will review the counselling requests with permission to follow up and agree a time with each learner.",
      "l2-m02": "Meera, what problem would your business idea solve? We can compare your goals and evening availability with the current PBA brief.",
      "l3-m02": "Dev, which career pathway interests you? We can check the responsible authority’s current entry notice together.",
      "l3-m04": "Dev, tell me your study hours. With your family’s permission, the academy counsellor can discuss preparation and point you to the official selection process."
    };
    const note = notes[task.missionId];
    if (!note) throw new Error("Missing fictional activity response for " + task.id);
    return note;
  }
  return undefined;
}
function finishMissions(state: DemoState, ids: string[]) {
  for (const id of ids) {
    const mission = missions.find(m => m.id === id);
    if (!mission) throw new Error("Missing seed mission " + id);
    for (const task of mission.tasks) {
      state = applyCommand(state, { type: "complete-task", taskId: task.id, answer: sampleAnswer(task) });
    }
  }
  return state;
}
function onDay(state: DemoState, day: number): DemoState {
  return { ...state, clock: state.month + "-" + String(day).padStart(2, "0") + "T09:00:00.000Z" };
}
function seedVerified(state: DemoState, opportunityId: DemoOpportunityId, number: number) {
  const requestId = "case-" + number;
  const submitted = applyCommand(state, { type: "submit-admission", opportunityId, requestId });
  return applyCommand(submitted, { type: "verify-admission", admissionId: "admission-" + opportunityId + "-" + requestId });
}

/** Replay the same prerequisite, assignment and verification rules used by interactive demo actions. */
export function seedScenario(id: ScenarioId = defaultScenario, month = "2026-11"): DemoState {
  if (!scenarios.some(s => s.id === id)) throw new DemoRuleError("Choose a listed demo scenario.");
  let state = blankState(id, month);
  if (id === "new") return state;
  state.onboardedAt = state.clock;
  if (id === "onboarded") return state;
  state = finishMissions(state, missions.filter(m => m.levelId === "level-1").map(m => m.id));
  if (id === "orientation-complete") return state;
  state = finishMissions(onDay(state, 2), ["l2-m01", "l2-m02"]);
  if (id === "aira-training") {
    return applyCommand(state, { type: "start-task", taskId: "l2-m03-t1" });
  }
  state = finishMissions(onDay(state, 4), ["l2-m03", "l2-m05", "l2-m06"]);
  state = seedVerified(onDay(state, 7), "aira", 1);
  if (id !== "aira-one") state = seedVerified(onDay(state, 11), "aira", 2);
  if (id !== "aira-one" && id !== "aira-two") state = seedVerified(onDay(state, 15), "aira", 3);
  if (id === "aira-one" || id === "aira-two" || id === "aira-three") {
    return applyCommand(state, { type: "submit-admission", opportunityId: "aira", requestId: "counselling-followup" });
  }
  if (id === "nidus-unlocked") return applyCommand(onDay(state, 16), { type: "start-task", taskId: "l3-m01-t1" });
  state = finishMissions(onDay(state, 17), ["l3-m01", "l3-m02", "l3-m03", "l3-m04", "l3-m06", "l3-m07"]);
  if (id === "both-active") {
    return applyCommand(state, { type: "submit-admission", opportunityId: "nidus", requestId: "counselling-followup" });
  }
  state = seedVerified(onDay(state, 21), "nidus", 4);
  state = seedVerified(onDay(state, 24), "nidus", 5);
  if (id === "five-verified") return applyCommand(state, { type: "submit-admission", opportunityId: "nidus", requestId: "next-counselling-followup" });
  return id === "new-month" ? applyCommand(state, { type: "start-month", month: nextMonth(month) }) : state;
}
