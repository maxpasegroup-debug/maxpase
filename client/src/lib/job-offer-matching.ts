import { dailyAvailabilityLabel } from "./daily-availability";

export const educationLevels = [
  "Below Class 10", "Class 10", "Class 12", "Diploma or ITI", "Bachelor’s degree",
  "Master’s degree", "Doctorate", "Other",
] as const;

export type JobMatchCriteria = { education: string | null; minimumDailyMinutes: number };

export function matchQualifications(criteria: JobMatchCriteria) {
  const requirements = [
    criteria.education,
    criteria.minimumDailyMinutes ? `Available for at least ${dailyAvailabilityLabel(criteria.minimumDailyMinutes)}` : null,
  ].filter(Boolean);
  return requirements.join(" · ") || "Open to all participants.";
}

export function profileMatchesJob(criteria: JobMatchCriteria, profile: { education: string; minutes: number } | null) {
  return (!criteria.education || criteria.education === profile?.education) && (profile?.minutes ?? 0) >= criteria.minimumDailyMinutes;
}
