import { onboardingService } from "./onboarding";
import { dashboardRead } from "./participant-dashboard";

export const practiceGuides = {
  communication: {
    title: "Learner conversations",
    introduction: "Practise listening to a learner, checking information and agreeing a follow-up.",
    turns: [
      { question: "I’m considering a few options. How would you help me compare them?", guidance: "Ask what the learner wants to achieve, listen, and check that you understood their priorities." },
      { question: "Could you tell me the fees and schedule?", guidance: "Ask which information they need. Offer to check a current approved source before quoting any details." },
      { question: "Can I have some time to think?", guidance: "Ask whether they want a follow-up. Let them choose the time and channel." }
    ]
  },
  aira: {
    title: "AIRA Startup Skool",
    introduction: "Rehearse an Academic Advisor conversation with a learner exploring PBA.",
    turns: [
      { question: "I’m curious about the PBA program. What would I do as a learner?", guidance: "Ask about the learner’s goal, then introduce one relevant activity from the published program." },
      { question: "How much time would I need, and where can I check the fees?", guidance: "Show the current program schedule and approved fee information. Offer to check any detail you cannot confirm." },
      { question: "I’d like to think about it. What would happen next?", guidance: "Offer a brochure, ask permission for a follow-up and let the learner choose when to hear from you." }
    ]
  },
  nidus: {
    title: "Nidus Academy",
    introduction: "Rehearse a Defence Career Mentor conversation with a student and their parent.",
    turns: [
      { question: "I’m interested in a defence career. Which pathway should I explore first?", guidance: "Ask the student about their interests and preparation. Offer to look up the current official entry notice together." },
      { question: "As a parent, how can I tell whether this preparation fits my child’s plans?", guidance: "Ask about their priorities, compare them with the approved academy material and explain who makes selection decisions." },
      { question: "Could we talk with a counsellor about school hours and training?", guidance: "Confirm that the family wants a referral, agree a time together and share only the questions they consent to pass on." }
    ]
  }
} as const;

export type PracticeTopic = keyof typeof practiceGuides;
const roleCodes = { aira: "JOB-001", nidus: "JOB-DCM" } as const;
export function practiceTopic(code?: string): PracticeTopic {
  return code === roleCodes.aira ? "aira" : code === roleCodes.nidus ? "nidus" : "communication";
}

type Enrollment = { opportunityCode: string; reference: string; status: string };
export function practiceSelection(enrollments: Enrollment[], topic?: string, reference?: string) {
  const allowed = enrollments.filter(row => row.status !== "CANCELLED" && practiceTopic(row.opportunityCode) !== "communication");
  const options = [...new Set(allowed.map(row => practiceTopic(row.opportunityCode)))];
  const matching = reference ? allowed.find(row => row.reference === reference) : allowed.find(row => !topic || practiceTopic(row.opportunityCode) === topic);
  const selected = matching && (!topic || topic === practiceTopic(matching.opportunityCode)) ? practiceTopic(matching.opportunityCode) : "communication";
  return { options, selected, reference: selected === "communication" ? undefined : matching?.reference };
}

// Only the participant's current, non-cancelled onboarding records unlock role material.
export async function readPracticeEnrollments(userId: string, canLearn: boolean | undefined, reference?: string) {
  const page = canLearn ? await dashboardRead(() => onboardingService.list(userId, true, { limit: 6, omitCancelled: true }), "workspace_training") : null;
  const enrollments = [...(page?.data?.records ?? [])];
  let unavailable = page?.status === "UNAVAILABLE";
  if (page?.data?.nextCursor) {
    const missing: { roleCode?: string; reference?: string }[] = Object.values(roleCodes)
      .filter(code => !enrollments.some(row => row.opportunityCode === code)).map(roleCode => ({ roleCode }));
    if (reference && !enrollments.some(row => row.reference === reference)) missing.push({ reference });
    const results = await Promise.all(missing.map(filter =>
      dashboardRead(() => onboardingService.list(userId, true, { ...filter, limit: 1, omitCancelled: true }), "workspace_training")));
    for (const result of results) {
      const row = result.data?.records[0];
      if (row && !enrollments.some(existing => existing.reference === row.reference)) enrollments.push(row);
      if (result.status === "UNAVAILABLE") unavailable = true;
    }
  }
  return { page, enrollments, unavailable };
}
