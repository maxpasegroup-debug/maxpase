import { overviewLinks } from "./overview-navigation";

export function isParticipantDashboardView(
  view?: string,
  query: Record<string, unknown> = {},
) {
  if (query.control === "boss" || query.management === "true") return false;
  return (
    !view ||
    overviewLinks.some(link => link.key === view) ||
    [
      "home",
      "overview",
      "search",
      "level-details",
      "mission-details",
      "opportunity-agreement",
      "monthly-review",
      "practice-room",
      "notifications",
      "opportunities",
      "apply",
      "my-applications",
      "my-onboarding",
      "my-day",
      "my-work",
      "job-space",
      "vision",
      "worker-training",
      "worker-reports",
      "worker-wallet",
      "worker-incentives",
      "worker-incentive-detail",
      "worker-statements",
      "worker-statement",
      "worker-payouts",
      "worker-resources",
      "worker-sops",
      "worker-help",
      "worker-sia",
      "worker-profile",
      "worker-messages",
      "my-leads",
      "my-followups",
      "lead-detail",
      "work-sops",
      "knowledge-detail",
    ].includes(view) ||
    !!view?.startsWith("worker-performance") ||
    !!view?.startsWith("worker-pip")
  );
}

export function learningPercent(
  completed: number,
  required: number,
  configured: boolean,
) {
  return configured && required > 0
    ? Math.round((Math.min(required, Math.max(0, completed)) / required) * 100)
    : null;
}

export function participantStage(
  worker: boolean,
  trainingRecords: number,
  acceptedOffer: boolean,
) {
  return worker
    ? "ACTIVE_WORKER"
    : trainingRecords > 0 || acceptedOffer
      ? "SELECTED_CANDIDATE"
      : "APPLICANT";
}
