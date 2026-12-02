import { applyExperience, type ExperienceCommand, type Experience } from "./participant-activity";
import { demoQuizPolicy, levels, missions, participant, quizzes, type DemoLevel, type DemoMission, type DemoTask } from "./catalog";
import { incentivePolicy, incentiveTotal, type DemoOpportunityId, type DemoIncentivePolicy } from "./policy";
import { demoAgreementForTask } from "./agreements";
import { updateEnquiry, type EnquiryCommand, type Enquiry } from "./enquiries";
import type { ScenarioId } from "./scenarios";

export class DemoRuleError extends Error {}

export type DemoStatus = "Locked" | "Available" | "In Progress" | "Pending Verification" | "Completed";
export type LevelStatus = "Completed" | "Active" | "Available" | "Locked" | "Coming Soon";
type TaskRecord = { startedAt: string; completedAt: string | null; answer?: string; draft?:string; quizAttempts?: number };
type Assignment = { id: string; opportunityId: DemoOpportunityId; acceptedAt: string; acceptedBy?: string; version?: string; terms?: string[] };
type Application = { id: string; enquiryId: string; createdAt: string };
export type DemoAdmission = {
  id: string; applicationId: string; opportunityId: DemoOpportunityId; learner: string; eligible: boolean;
  status: "pending" | "verified"; submittedAt: string; reversal?: { at: string; reason: string }; verifiedAt: string | null; verifiedBy: string | null;
};
export type DemoState = {
  experience?: Experience;
  scenarioId: ScenarioId; participantId: string; month: string; clock: string;
  onboardedAt?: string;
  cycles: { month: string; target: number; policy?: DemoIncentivePolicy }[];
  taskProgress: Record<string, TaskRecord>; levelCompletions: Record<string, string>;
  assignments: Assignment[]; enquiries: Enquiry[]; applications: Application[]; admissions: DemoAdmission[];
};
export type DemoCommand =
  | ExperienceCommand
  | EnquiryCommand
  | { type: "start-task"; taskId: string }
  | { type: "save-task-draft"; taskId:string; response:string }
  | { type: "complete-task"; taskId: string; answer?: string; target?: number }
  | { type: "submit-admission"; opportunityId: DemoOpportunityId; requestId: string }
  | { type: "verify-admission"; admissionId: string }
  | { type: "reverse-admission"; admissionId: string; reason: string }
  | { type: "start-month"; month: string }
  | { type: "set-target"; target: number };

export function nextMonth(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === "9999-12") throw new DemoRuleError("Invalid demo month.");
  const [year, m] = month.split("-").map(Number);
  return m === 12 ? (year + 1).toString().padStart(4, "0") + "-01" : month.slice(0, 4) + "-" + String(m + 1).padStart(2, "0");
}
export function blankState(scenarioId: ScenarioId, month: string): DemoState {
  nextMonth(month);
  return { scenarioId, participantId: participant.id, month, clock: month + "-01T09:00:00.000Z",
    cycles: [{ month, target: participant.monthlyTarget, policy: structuredClone(incentivePolicy) }], taskProgress: {}, levelCompletions: {},
    assignments: [], enquiries: [], applications: [], admissions: [] };
}

function eligibleRows(state: DemoState) {
  const verified: DemoAdmission[] = [], pending: DemoAdmission[] = [];
  const seenApplications = new Set<string>(), seenAdmissions = new Set<string>();
  const enquiries = new Map(state.enquiries.map(row => [row.id, row]));
  const applications = new Map(state.applications.map(row => [row.id, row]));
  // Approved evidence takes precedence if an imported fixture contains two rows for one application.
  const candidates = [...state.admissions].sort((a, b) => Number(b.status === "verified") - Number(a.status === "verified")
    || (a.verifiedAt ?? a.submittedAt).localeCompare(b.verifiedAt ?? b.submittedAt));
  for (const row of candidates) {
    if (!row.eligible) continue;
    const assignment = state.assignments.find(a => a.opportunityId === row.opportunityId);
    const application = applications.get(row.applicationId);
    const enquiry = application && enquiries.get(application.enquiryId);
    if (!assignment || assignment.acceptedAt > row.submittedAt || enquiry?.opportunityId !== row.opportunityId) continue;
    if (row.status === "verified" && (!row.verifiedAt || !row.verifiedBy || row.verifiedAt < row.submittedAt)) continue;
    if (seenApplications.has(row.applicationId) || seenAdmissions.has(row.id)) continue;
    seenApplications.add(row.applicationId);
    seenAdmissions.add(row.id);
    (row.status === "verified" ? verified : pending).push(row);
  }
  return { verified, pending };
}

const calendar = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" });
export function recognitionMonth(instant: string) {
  const parts = calendar.formatToParts(new Date(instant));
  return parts.find(p => p.type === "year")!.value + "-" + parts.find(p => p.type === "month")!.value;
}

export type DemoLedgerEntry = { id: string; admissionId: string; opportunityId: DemoOpportunityId; policyId: string;
  type: "CREDIT" | "REVERSAL" | "POLICY_REQUIRED"; at: string; earnedMonth: string; month: string; amount: number; reason: string };

/** Replay verified evidence in posting order. A later correction keeps the original credit and its accounting month. */
export function demoLedger(state: DemoState) {
  const { verified } = eligibleRows(state);
  const events = verified.flatMap(row => {
    const events = [{ row, at: row.verifiedAt!, reversal: false }];
    if (row.reversal && row.reversal.at >= row.verifiedAt!) events.push({ row, at: row.reversal.at, reversal: true });
    return events;
  }).sort((a,b) => a.at.localeCompare(b.at) || Number(a.reversal) - Number(b.reversal) || a.row.id.localeCompare(b.row.id));
  const balances = new Map<string, { count: number; recognized: number }>();
  const entries: DemoLedgerEntry[] = [];
  for (const { row, at, reversal } of events) {
    const earnedMonth = recognitionMonth(row.verifiedAt!);
    const cycle = state.cycles.find(c => c.month === earnedMonth);
    if (!cycle) continue;
    const policy = cycle.policy ?? incentivePolicy;
    if (!policy.opportunityIds.includes(row.opportunityId)) continue;
    const bucket = [earnedMonth, policy.id, policy.aggregation === "SHARED" ? "shared" : row.opportunityId].join("/");
    const before = balances.get(bucket) ?? { count: 0, recognized: 0 };
    const count = before.count + (reversal ? -1 : 1), recognized = incentiveTotal(count, policy);
    const amount = recognized - before.recognized;
    balances.set(bucket, { count, recognized });
    const type = reversal ? "REVERSAL" : count > policy.maximumPublishedAdmissions ? "POLICY_REQUIRED" : "CREDIT";
    entries.push({ id: row.id + (reversal ? "/reverse" : "/verify"), admissionId: row.id, opportunityId: row.opportunityId,
      policyId: policy.id, at, earnedMonth, month: recognitionMonth(at), amount, type,
      reason: reversal ? row.reversal!.reason : type === "POLICY_REQUIRED" ? "Additional admissions require a published rate." : "Independently verified admission." });
  }
  return entries;
}

export function monthSummary(state: DemoState, month = state.month) {
  const cycle = state.cycles.find(c => c.month === month);
  if (!cycle) throw new DemoRuleError("Choose an existing demo cycle.");
  const policy = cycle.policy ?? incentivePolicy;
  const allowed = (row: DemoAdmission) => policy.opportunityIds.includes(row.opportunityId);
  const evidence = eligibleRows(state);
  const verified = evidence.verified.filter(row => allowed(row) && recognitionMonth(row.verifiedAt!) === month
    && (!row.reversal || recognitionMonth(row.reversal.at) > month));
  const stillPending = [...evidence.pending, ...evidence.verified].filter(row => allowed(row) && recognitionMonth(row.submittedAt) <= month
    && (!row.verifiedAt || recognitionMonth(row.verifiedAt) > month));
  const ledger = demoLedger(state).filter(e => e.month === month);
  const earned = ledger.reduce((n,e) => n+e.amount,0);
  const groups = policy.aggregation === "SHARED" ? [policy.opportunityIds] : policy.opportunityIds.map(id => [id]);
  let pendingEstimate=0, awaitingPolicy=0;
  for (const scope of groups) {
    const count = verified.filter(r => scope.includes(r.opportunityId)).length;
    const pipeline = stillPending.filter(r => scope.includes(r.opportunityId)).length;
    pendingEstimate += incentiveTotal(count+pipeline,policy) - incentiveTotal(count,policy);
    awaitingPolicy += Math.max(0,count-policy.maximumPublishedAdmissions);
  }
  return { month, target: cycle.target, verifiedAdmissions: verified.length, earned, pendingAdmissions: stillPending.length, pendingEstimate, awaitingPolicy, ledger, policy };
}

export type TaskView = DemoTask & { status: DemoStatus; progress: number; completedAt: string | null; quizAttempts?:number; draft?:string };
export type MissionView = Omit<DemoMission, "tasks"> & { status: DemoStatus; progress: number; completedAt: string | null; tasks: TaskView[] };

function taskView(state: DemoState, task: DemoTask, open: boolean, verified: DemoAdmission[], pending: DemoAdmission[]): TaskView {
  const record = state.taskProgress[task.id];
  if (task.type === "verify-admission") {
    const required = task.admissionsRequired ?? 1;
    const completedAt = verified[required - 1]?.verifiedAt ?? null;
    const status: DemoStatus = !open ? "Locked" : completedAt ? "Completed" : pending.length ? "Pending Verification" : verified.length ? "In Progress" : "Available";
    return { ...task, status, completedAt: open ? completedAt : null, progress: Math.min(100, Math.floor(100 * verified.length / required)) };
  }
  const status: DemoStatus = !open ? "Locked" : record?.completedAt ? "Completed" : record ? "In Progress" : "Available";
  return { ...task, status, quizAttempts: record?.quizAttempts, draft:open && !record?.completedAt ? record?.draft : undefined, progress: status === "Completed" ? 100 : 0, completedAt: open ? record?.completedAt ?? null : null };
}

function describeJourney(state: DemoState, catalogLevels: readonly DemoLevel[] = levels) {
  const rows = eligibleRows(state);
  const verified = rows.verified.filter(a => !a.reversal), pending = rows.pending;
  const missionViews: MissionView[] = [];
  const levelViews = catalogLevels.map((level, index) => {
    const previous = catalogLevels[index - 1];
    const open = level.publication === "published" && (!previous || Boolean(state.levelCompletions[previous.id]));
    const rows = missions.filter(mission => mission.levelId === level.id).map(mission => {
      let tasksOpen = open && mission.prerequisites.every(id => missionViews.some(m => m.id === id && m.status === "Completed"));
      const viewTasks = mission.tasks.map(task => {
        const row = taskView(state, task, tasksOpen, verified.filter(r => r.opportunityId === level.opportunityId), pending.filter(r => r.opportunityId === level.opportunityId));
        tasksOpen = tasksOpen && row.status === "Completed";
        return row;
      });
      const complete = viewTasks.length > 0 && viewTasks.every(t => t.status === "Completed");
      const status: DemoStatus = complete ? "Completed" : viewTasks.every(t => t.status === "Locked") ? "Locked"
        : viewTasks.some(t => t.status === "Pending Verification") ? "Pending Verification"
        : viewTasks.some(t => t.status === "Completed" || t.status === "In Progress") ? "In Progress" : "Available";
      const progress = viewTasks.length ? Math.floor(viewTasks.reduce((n, t) => n + t.progress, 0) / viewTasks.length) : 0;
      const completedAt = complete ? viewTasks.map(t => t.completedAt!).sort().at(-1)! : null;
      const row = { ...mission, tasks: viewTasks, progress, status, completedAt };
      missionViews.push(row);
      return row;
    });
    const required = rows.filter(m => m.required);
    const done = Boolean(state.levelCompletions[level.id]) || (open && required.length > 0 && required.every(m => m.status === "Completed"));
    const status: LevelStatus = level.publication === "coming-soon" ? "Coming Soon" : done ? "Completed" : !open ? "Locked"
      : level.activatesOnAssignment && !state.assignments.some(a => a.opportunityId === level.opportunityId) ? "Available" : "Active";
    const progress = required.length ? Math.floor(required.reduce((n, m) => n + m.progress, 0) / required.length) : 0;
    return { ...level, status, progress };
  });
  return { levels: levelViews, missions: missionViews, verified };
}

export function derive(state: DemoState, catalogLevels: readonly DemoLevel[] = levels) {
  const { levels: levelViews, missions: missionViews, verified } = describeJourney(state, catalogLevels);
  const airaAdmissions = verified.filter(r => r.opportunityId === "aira").length;
  const nidusAdmissions = verified.filter(r => r.opportunityId === "nidus").length;
  const airaThreshold = Math.max(0, ...missionViews.filter(m => m.levelId === "level-2" && m.required)
    .flatMap(m => m.tasks.map(t => t.admissionsRequired ?? 0)));
  const currentLevel = levelViews.filter(level => level.status !== "Locked" && level.status !== "Coming Soon").at(-1)?.number ?? 0;
  return { currentLevel, levels: levelViews, missions: missionViews, monthly: monthSummary(state), airaAdmissions, nidusAdmissions,
    remainingToUnlock: Math.max(0, airaThreshold - airaAdmissions) };
}

const fictionalLearners = ["Kavya S.", "Dev A.", "Meera V.", "Arun P.", "Isha R.", "Nila M.", "Kiran B.", "Reva D.", "Anil J.", "Tara N."];
function newEnquiry(state: DemoState, opportunityId: DemoOpportunityId, id: string): Enquiry {
  const learner = fictionalLearners[state.enquiries.length % fictionalLearners.length];
  const question = opportunityId === "aira" ? "Can an evening learner explore a business idea through the PBA program?"
    : "Could a counsellor explain how academy preparation fits around school hours?";
  const enquiry = { id: "enquiry-" + id, opportunityId, learner, question, agreedContact: "Saturday afternoon counselling call", createdAt: state.clock };
  state.enquiries.push(enquiry);
  return enquiry;
}
function newApplication(state: DemoState, opportunityId: DemoOpportunityId, id: string) {
  const enquiry = state.enquiries.find(e => e.opportunityId === opportunityId && !state.applications.some(a => a.enquiryId === e.id))
    ?? newEnquiry(state, opportunityId, id);
  const application = { id: "application-" + id, enquiryId: enquiry.id, createdAt: state.clock };
  state.applications.push(application);
  return application;
}
function timeForCommand(state: DemoState) {
  const next = new Date(Date.parse(state.clock) + 60_000).toISOString();
  return recognitionMonth(next) === state.month ? next : state.clock;
}

function setMonthlyTarget(state: DemoState, target: number) {
  if (!Number.isSafeInteger(target) || target < 1) throw new DemoRuleError("Enter a positive whole-rupee target.");
  const cycle = state.cycles.find(c => c.month === state.month)!;
  if (cycle.target === target) return false;
  cycle.target = target;
  return true;
}

function completeTask(state: DemoState, task: TaskView, answer = "") {
  if (typeof answer !== "string" || answer.length > 1500) throw new DemoRuleError("Use a short demo response.");
  const text = answer.trim();
  if (task.type === "complete-quiz") {
    const quiz = quizzes.find(q => q.id === task.quizId);
    const answerIndex = Number(text);
    if (!quiz || !/^\d+$/.test(text) || !quiz.options[answerIndex]) throw new DemoRuleError("Choose one of the quiz answers.");
    const record = state.taskProgress[task.id] ?? { startedAt:state.clock, completedAt:null };
    if ((record.quizAttempts ?? 0) >= demoQuizPolicy.maxAttempts) throw new DemoRuleError("The assessment attempt limit has been reached.");
    state.taskProgress[task.id] = { ...record, answer:text, quizAttempts:(record.quizAttempts ?? 0)+1 };
    if (answerIndex !== quiz.correctIndex) return;
  }
  if (task.type === "accept-agreement" && text !== "accept") throw new DemoRuleError("Confirm the demo assignment terms first.");
  if ((task.type === "practice-ai" || task.type === "submit-activity") && text.length < 12) {
    throw new DemoRuleError("Add a response of at least 12 characters.");
  }
  const mission = missions.find(m => m.id === task.missionId)!;
  const opportunityId = levels.find(l => l.id === mission.levelId)?.opportunityId;
  if (opportunityId && task.type === "accept-agreement" && !state.assignments.some(a => a.opportunityId === opportunityId)) {
    const agreement = demoAgreementForTask(task.id);
    if (!agreement) throw new DemoRuleError("Choose a published assignment agreement.");
    state.assignments.push({ id: "assignment-" + opportunityId, opportunityId, acceptedAt: state.clock, acceptedBy: state.participantId, version: agreement.version, terms: agreement.terms });
  }
  if (opportunityId && (task.type === "record-enquiry" || task.type === "track-application")) {
    if (!state.assignments.some(a => a.opportunityId === opportunityId)) throw new DemoRuleError("Accept this opportunity assignment first.");
    if (task.type === "record-enquiry") newEnquiry(state, opportunityId, task.id);
    else newApplication(state, opportunityId, task.id);
  }
  state.taskProgress[task.id] = { ...state.taskProgress[task.id], startedAt: state.taskProgress[task.id]?.startedAt ?? state.clock, completedAt: state.clock, ...(text ? { answer: text } : {}) };
}

export function applyCommand(input: DemoState, command: DemoCommand): DemoState {
  const state = structuredClone(input);
  state.clock = timeForCommand(state);
  switch (command.type) {
    case "save-profile": case "ask-mentor": case "contact-support": case "notice-read":
      applyExperience(state,command,derive(input));
      break;
    case "create-enquiry": case "edit-enquiry": case "apply-enquiry": case "submit-enquiry":
      if (!updateEnquiry(state, command)) return input;
      break;
    case "set-target": {
      if (!setMonthlyTarget(state, command.target)) return input;
      break;
    }
    case "start-month": {
      if (command.month === state.month) return input;
      if (command.month !== nextMonth(state.month)) throw new DemoRuleError("Start the immediately following demo month.");
      const { target } = monthSummary(state);
      state.month = command.month;
      state.cycles.push({ month: command.month, target, policy: structuredClone(incentivePolicy) });
      state.clock = command.month + "-01T09:00:00.000Z";
      break;
    }
    case "start-task":
    case "save-task-draft":
    case "complete-task": {
      const task = derive(input).missions.flatMap(m => m.tasks).find(t => t.id === command.taskId);
      if (!task || task.status === "Locked") throw new DemoRuleError("Complete the prerequisites to open this task.");
      if (command.type === "complete-task" && command.target !== undefined) {
        if (task.id !== "l1-m03-t1") throw new DemoRuleError("Use the monthly planning activity to set a target.");
        setMonthlyTarget(state, command.target);
      }
      if (task.status === "Completed") return input;
      if (command.type === "save-task-draft") {
        if (!["submit-activity","practice-ai"].includes(task.type) || !command.response.trim() || command.response.length>1500) throw new DemoRuleError("Enter a short activity note before saving.");
        const prior = state.taskProgress[task.id];
        if (prior?.draft===command.response) return input;
        state.taskProgress[task.id]={...prior,startedAt:prior?.startedAt ?? state.clock,completedAt:null,draft:command.response};
        break;
      }
      if (task.type === "verify-admission") throw new DemoRuleError("Admission milestones require verified eligible demo records.");
      if (command.type === "start-task") {
        if (state.taskProgress[task.id]) return input;
        state.taskProgress[task.id] = { startedAt: state.clock, completedAt: null };
      } else completeTask(state, task, command.answer);
      break;
    }
    case "submit-admission": {
      if (!incentivePolicy.opportunityIds.includes(command.opportunityId) || !state.assignments.some(a => a.opportunityId === command.opportunityId)) {
        throw new DemoRuleError("Accept an approved demo opportunity assignment first.");
      }
      if (typeof command.requestId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(command.requestId)) throw new DemoRuleError("Invalid demo admission reference.");
      const key = command.opportunityId + "-" + command.requestId;
      const id = "admission-" + key;
      if (state.admissions.some(a => a.id === id)) return input;
      const application = state.applications.find(a => !state.admissions.some(r => r.applicationId === a.id)
        && state.enquiries.some(e => e.id === a.enquiryId && e.opportunityId === command.opportunityId)) ?? newApplication(state, command.opportunityId, key);
      const enquiry = state.enquiries.find(e => e.id === application.enquiryId)!;
      state.admissions.push({ id, opportunityId: command.opportunityId, learner: enquiry.learner, applicationId: application.id, submittedAt: state.clock,
        verifiedAt: null, verifiedBy: null, eligible: true, status: "pending" });
      break;
    }
    case "verify-admission": {
      const admission = state.admissions.find(a => a.id === command.admissionId);
      if (!admission) throw new DemoRuleError("Choose an existing demo admission.");
      if (admission.status === "verified") return input;
      if (!eligibleRows(state).pending.some(r => r.id === admission.id)) throw new DemoRuleError("This admission does not meet demo verification requirements.");
      admission.status = "verified";
      admission.verifiedAt = state.clock;
      admission.verifiedBy = "Demo admissions desk";
      break;
    }
    case "reverse-admission": {
      const admission = state.admissions.find(a => a.id === command.admissionId);
      if (!admission || admission.status !== "verified") throw new DemoRuleError("Choose a previously verified admission.");
      if (admission.reversal) return input;
      const reason = command.reason?.trim();
      if (!reason || reason.length > 500) throw new DemoRuleError("Record the reason for this reversal.");
      admission.reversal = { at: state.clock, reason };
      break;
    }
    default: throw new DemoRuleError("Unknown demo action.");
  }

  for (const level of describeJourney(state).levels) {
    if (level.status === "Completed" && !state.levelCompletions[level.id]) state.levelCompletions[level.id] = state.clock;
  }
  return state;
}
