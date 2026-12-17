import { z } from "zod";

const minutes = z.coerce.number().int().min(5).max(720);
export const applicantProfile = z.object({
  age: z.coerce.number().int().min(1).max(120),
  education: z.string().trim().min(1).max(160),
  location: z.string().trim().min(1).max(160),
  minutes,
  experience: z.string().trim().max(800),
  consent: z.literal("accepted")
}).strict();
// Older profiles include a language preference alongside the current answers.
const storedApplicantProfile = applicantProfile.strip();
export const earningPreferences = z.object({ reason: z.string().trim().min(1).max(500), minutes }).strict();
export const cycleDecision = z.object({ direction: z.enum(["CONTINUE", "COACHING", "EXIT"]), nextMonth: z.string().trim().min(3).max(1000) }).strict();
export const journeyMilestone = z.object({ day: z.number().int(), activity: z.string(), admissions: z.number().int().nullable() });
export const studyFocus = z.enum(["Learn the approved material", "Practise the approved activity", "Review evidence and feedback"]);
export const journeyPlan = z.object({
  focus: studyFocus.optional(), reference: z.string().uuid(), title: z.string(), target: z.number().int().positive(), minutes, reason: z.string(),
  admissions: z.number().int().nullable(), estimateMinor: z.string().nullable(), policy: z.string().nullable(),
  daily: z.array(z.object({ day: z.number().int(), title: z.string(), minutes: z.number().int() })).default([]), milestones: z.array(journeyMilestone), startedAt: z.string()
});
export const personalPlan = earningPreferences.extend({
  version: z.literal(1), target: z.number().int().positive(), confirmedAt: z.iso.datetime()
});
export const personalPlanSteps = [
  "Review the published opportunities and shortlist a role that fits your interests.",
  "Compare its eligibility, training and time requirements with your availability.",
  "Apply when eligible and check your application before preparing for assigned learning."
];
function readJourneyMetadata(raw: string | null) {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

function savedApplicant(value: unknown) {
  return value ? storedApplicantProfile.safeParse(value).data ?? null : null;
}

export function hasApplicantProfile(raw: string | null) {
  return savedApplicant(readJourneyMetadata(raw)?.niceJobsApplicant) !== null;
}

export function journeyProfile(raw: string | null) {
  const meta = readJourneyMetadata(raw);
  const savedPersonalPlan = personalPlan.safeParse(meta?.niceJobsPersonalPlan).data;
  return {
    ...(savedPersonalPlan && {personalPlan:savedPersonalPlan}),
    ...(z.iso.datetime().safeParse(meta?.niceJobsOnboarding?.opportunityEcosystemCompletedAt).success && {ecosystemComplete:true as const}),
    ...(z.iso.datetime().safeParse(meta?.niceJobsOnboarding?.initialEarningPlanCompletedAt).success && {initialPlanComplete:true as const}),
    applicant: savedApplicant(meta?.niceJobsApplicant),
    preferences: earningPreferences.safeParse(meta?.niceJobsEarningPreferences).data ?? null,
    plan: journeyPlan.safeParse(meta?.niceJobsJourneyPlan).data ?? null
  };
}

export function earningPlanSetupHref(gateway: string) {
  return gateway + "?view=vision&editTarget=setup#plan-target";
}

export function participantSignupBase(gateway: string) {
  return (gateway.startsWith("/sites/jobs") ? "/sites/jobs" : "") + "/signup/";
}

export function nextPlanningStep(profile: ReturnType<typeof journeyProfile>, target: number | null, gateway: string) {
  const signup = participantSignupBase(gateway);
  if (!profile.applicant) return { href: signup + "about-you", title: "Complete your participant profile" };
  if (!profile.ecosystemComplete) return { href: signup + "next", title: "Explore the opportunity ecosystem" };
  if (!target || !profile.preferences) return { href: earningPlanSetupHref(gateway), title: "Set your monthly goal and daily time" };
  if (!profile.initialPlanComplete && !profile.plan) return { href: signup + "target-complete", title: "Review your personal earning plan" };
  return null;
}
