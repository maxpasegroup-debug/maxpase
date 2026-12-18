import { overviewSection } from "./overview-navigation";

export function isParticipantDashboardView(
  view?: string,
  query: Record<string, unknown> = {},
) {
  if (query.control === "boss" || query.management === "true") return false;
  return !view || isJobLevelTool(view) || view === "search" || overviewSection(view) !== undefined;
}

export const jobLevelLabels = {
  "job-details": "Job Details",
  lessons: "Lessons",
  "live-sessions": "Live Sessions",
  "level-leads": "My Leads",
  "share-resources": "Marketing Kit",
} as const;
export type JobLevelTool = keyof typeof jobLevelLabels;

export function isJobLevelTool(value: unknown): value is JobLevelTool {
  return typeof value === "string" && Object.hasOwn(jobLevelLabels, value);
}

// Lesson links issued before the tabs were separated only carry a lesson or material ID.
export function jobLevelTool(query: Record<string, unknown>): JobLevelTool | undefined {
  if (isJobLevelTool(query.tool)) return query.tool;
  if ([query.lesson, query.lessonAfter, query.material].some(value => typeof value === "string" && value)) return "lessons";
  if (query.view === "training-resources" || query.view === "worker-training") return "lessons";
}

// Retired participant routes can still arrive from bookmarks or old notifications.
export function participantJobView(view: string, query: Record<string, unknown>) {
  if (["home", "overview"].includes(view)) return "journey-map";
  if (view === "level-details" && query.tool === "worker-help") return "worker-help";
  if (isJobLevelTool(view) || (view === "level-details" && isJobLevelTool(query.tool))) {
    // A saved link must identify a specific job. Never guess from the active level.
    return [query.job, query.level, query.assignmentId, query.application, query.reference].some(value => typeof value === "string" && value)
      ? "level-details" : "journey-map";
  }
  if (["missions", "training-resources", "worker-training", "my-onboarding", "practice-room", "mission-details"].includes(view)) {
    return [query.job, query.level, query.assignmentId, query.reference, query.application, query.mission,
      query.task, query.resource, query.scenario].some(value => typeof value === "string" && value)
      ? "level-details" : "journey-map";
  }
  if (["apply", "my-applications", "opportunity-agreement", "opportunity-details", "opportunities", "job-space"].includes(view)) {
    return [query.job, query.level, query.versionId, query.reference].some(value => typeof value === "string" && value)
      ? "level-details" : "journey-map";
  }
  if (typeof query.job === "string" && view === "admission-tracker" && query.tool === "level-leads") return "level-details";
  return view;
}
