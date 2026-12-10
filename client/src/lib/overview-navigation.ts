export const overviewGroups = [
  { title: "Workspace", links: [
    { key: "home", label: "Today" },
    { key: "journey-map", label: "My Journey" },
    { key: "missions", label: "My Missions" },
    { key: "earnings-overview", label: "My Earnings" },
    { key: "worker-profile", label: "Profile & Support" },
  ] },
  { title: "Learning and planning", links: [
    { key: "training-resources", label: "My Training" },
    { key: "vision", label: "My Earning Plan" },
    { key: "progress-30", label: "30-Day Progress" },
  ] },
  { title: "Opportunities", links: [
    { key: "opportunities", label: "Opportunities" },
    { key: "opportunity-details", label: "Opportunity Details" },
    { key: "admission-tracker", label: "My Admissions" },
    { key: "share-resources", label: "Share & Resources" },
  ] },
] as const;

export type OverviewView = typeof overviewGroups[number]["links"][number]["key"];
export const overviewLinks = overviewGroups.flatMap<{ key: OverviewView; label: string }>(group => group.links);

const relatedSections: Partial<Record<string, OverviewView>> = {
  "job-space": "opportunities", "work-sops": "share-resources", "worker-reports": "progress-30",
  "worker-performance": "progress-30", "worker-performance-detail": "progress-30", "worker-performance-evidence": "progress-30",
  "worker-pips": "progress-30", "worker-pip": "progress-30",
  overview: "home", "level-details": "journey-map", "mission-details": "missions", "my-work": "missions", "my-day": "missions",
  "worker-training": "training-resources", "my-onboarding": "training-resources", "worker-sops": "share-resources",
  "worker-resources": "share-resources", "knowledge-detail": "share-resources", apply: "opportunity-details",
  "my-applications": "opportunities", "opportunity-agreement": "opportunity-details", "practice-room": "training-resources",
  "worker-wallet": "earnings-overview", "worker-payouts": "earnings-overview", "worker-statements": "earnings-overview",
  "worker-statement": "earnings-overview", "monthly-review": "progress-30", "worker-incentives": "earnings-overview",
  "worker-incentive-detail": "earnings-overview", "my-leads": "admission-tracker", "my-followups": "admission-tracker",
  "lead-detail": "admission-tracker", "worker-messages": "worker-profile", "worker-help": "worker-profile", notifications: "worker-profile",
};

export function overviewSection(view: string): OverviewView | undefined {
  return overviewLinks.find(link => link.key === view)?.key
    ?? (Object.hasOwn(relatedSections, view) ? relatedSections[view] : undefined);
}
