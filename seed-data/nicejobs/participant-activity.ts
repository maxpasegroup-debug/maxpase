import type { DemoState, derive } from "./engine";
import { participant, opportunities } from "./catalog";

type Turn = { key: string; at: string; question: string; response: string };
export type Experience = {
  profile?: { name: string; language: string; timezone: string };
  requests?: { key: string; subject: string; message: string; at: string }[];
  readNotices?: string[];
  conversations?: { key: string; turns: Turn[] }[];
};
export type ExperienceCommand =
  | { type: "save-profile"; name: string; language: string; timezone: string }
  | { type: "ask-mentor"; key: string; question: string; conversation: string }
  | { type: "contact-support"; key: string; subject: string; message: string }
  | { type: "notice-read"; id: string; read: boolean };

type Journey = ReturnType<typeof derive>;
export function recommendedMission(data: Journey) {
  const open = data.missions.filter((m) => m.status === "Available" || m.status === "In Progress");
  const current = data.levels.find(level => level.number === data.currentLevel);
  const job = open.find(mission => mission.levelId === current?.id && ["Outreach", "Admissions"].includes(mission.category)
    && mission.tasks.some(task => ["submit-activity", "record-enquiry", "track-application"].includes(task.type)));
  return open.find(mission => mission.status === "In Progress") ?? job ?? open.find(mission => mission.required) ?? open[0];
}
export function demoGuidance(state: DemoState, data: Journey, question: string) {
  const topic = question.toLowerCase();
  const next = recommendedMission(data);
  const currency = (n: number) => "₹" + n.toLocaleString("en-IN");
  if (/goal|earn|target|policy|paid/.test(topic))
    return (
      "Your monthly goal is " +
      currency(data.monthly.target) +
      ". Verified demo entitlement is " +
      currency(data.monthly.earned) +
      " from " +
      data.monthly.verifiedAdmissions +
      " eligible admissions. Check the policy table in My Earning Plan for the next tier."
    );
  if (/unlock|level|opportunit/.test(topic))
    return (
      "You are at level " +
      data.currentLevel +
      ". " +
      (data.currentLevel === 2
        ? data.remainingToUnlock +
          " more verified AIRA admissions toward Level 3. The level detail also shows required training and agreement progress."
        : "Open My Journey to see your required milestones and assignment status.")
    );
  if (/enquir|admission|pipeline|follow/.test(topic))
    return (
      "Your tracker contains " +
      state.enquiries.length +
      " enquiries and " +
      state.applications.length +
      " applications. Review the latest counselling status and follow up only through the agreed contact channel."
    );
  if (/role|assign/.test(topic))
    return state.assignments.length
      ? "Your accepted demo assignments are " +
          state.assignments.map((a) => opportunities.find((o) => o.id === a.opportunityId)?.role).join(", ") +
          ". Open the assignment to review its terms."
      : "You have no accepted assignment yet. Check the opportunity requirements.";
  return next
    ? "Your next available mission is “" +
        next.title +
        "”. " +
        next.description +
        " Allow about " +
        next.minutes +
        " minutes. " +
        next.completionCriteria
    : "There are no actionable missions at the moment. Review submitted evidence and your admissions tracker.";
}
export function applyExperience(state: DemoState, cmd: ExperienceCommand, data: Journey) {
  const experience = (state.experience ??= {});
  switch (cmd.type) {
    case "save-profile":
      try {
        new Intl.DateTimeFormat("en", { timeZone: cmd.timezone });
      } catch {
        throw new Error("Choose a valid timezone.");
      }
      experience.profile = { name: cmd.name, language: cmd.language, timezone: cmd.timezone };
      break;
    case "notice-read": {
      if (!state.admissions.some((a) => a.id === cmd.id)) throw new Error("Activity unavailable.");
      const read = new Set(experience.readNotices);
      if (cmd.read) read.add(cmd.id);
      else read.delete(cmd.id);
      experience.readNotices = [...read];
      break;
    }
    case "contact-support": {
      const requests = (experience.requests ??= []);
      if (!requests.some((r) => r.key === cmd.key))
        requests.unshift({ key: cmd.key, subject: cmd.subject, message: cmd.message, at: state.clock });
      break;
    }
    case "ask-mentor": {
      const chats = (experience.conversations ??= []);
      if (chats.some((chat) => chat.turns.some((turn) => turn.key === cmd.key))) break;
      let chat = chats.find((c) => c.key === cmd.conversation);
      if (!chat) {
        chat = { key: cmd.conversation, turns: [] };
        chats.unshift(chat);
      }
      chat.turns.push({
        key: cmd.key,
        question: cmd.question,
        response: demoGuidance(state, data, cmd.question),
        at: state.clock,
      });
      break;
    }
  }
}
export const demoProfile = (state: DemoState) =>
  state.experience?.profile ?? { name: participant.name, timezone: participant.timezone, language: "en" };
