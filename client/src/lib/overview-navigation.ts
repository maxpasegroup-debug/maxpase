export const primaryLinks = [
  { key: "home", label: "Today", shortLabel: "Today" },
  { key: "journey-map", label: "My Journey", shortLabel: "Journey" },
  { key: "missions", label: "My Missions", shortLabel: "Missions" },
  { key: "earnings-overview", label: "My Earnings", shortLabel: "Earnings" },
  { key: "worker-profile", label: "Profile & Support", shortLabel: "Profile" },
] as const;

export const secondaryGroups = [
  { title: "Learning and planning", links: [
    { key: "training-resources", label: "My Training" },
    { key: "vision", label: "My Earning Plan" },
    { key: "progress-30", label: "30-Day Progress" },
  ] },
  { title: "Opportunities", links: [
    { key: "opportunities", label: "Opportunities" },
    { key: "admission-tracker", label: "My Admissions" },
    { key: "share-resources", label: "Share & Resources" },
  ] },
] as const;

export type OverviewView = typeof primaryLinks[number]["key"] | typeof secondaryGroups[number]["links"][number]["key"];
export const overviewLinks = [
  ...primaryLinks,
  ...secondaryGroups.flatMap<{ key: OverviewView; label: string }>(group => group.links),
];

const details: Partial<Record<string, readonly [OverviewView, string]>> = {
  overview: ["home", "Today"],
  "level-details": ["journey-map", "Level details"],
  "mission-details": ["missions", "Mission details"],
  "my-work": ["missions", "My work"],
  "my-day": ["missions", "My day"],
  "job-space": ["opportunities", "My assignment"],
  "opportunity-details": ["opportunities", "Opportunity details"],
  "opportunity-agreement": ["opportunities", "Agreement"],
  apply: ["opportunities", "Application"],
  "my-applications": ["opportunities", "My applications"],
  "worker-training": ["training-resources", "Training"],
  "my-onboarding": ["training-resources", "Training records"],
  "practice-room": ["training-resources", "Practice room"],
  "work-sops": ["share-resources", "Work instructions"],
  "worker-sops": ["share-resources", "Work instructions"],
  "worker-resources": ["share-resources", "Work resources"],
  "knowledge-detail": ["share-resources", "Content details"],
  "worker-reports": ["progress-30", "Work reports"],
  "worker-performance": ["progress-30", "Performance"],
  "worker-performance-detail": ["progress-30", "Performance record"],
  "worker-performance-evidence": ["progress-30", "Performance evidence"],
  "worker-pips": ["progress-30", "Improvement plans"],
  "worker-pip": ["progress-30", "Improvement plan"],
  "monthly-review": ["progress-30", "Monthly review"],
  "worker-wallet": ["earnings-overview", "Wallet"],
  "worker-payouts": ["earnings-overview", "Payouts"],
  "worker-statements": ["earnings-overview", "Statements"],
  "worker-statement": ["earnings-overview", "Statement"],
  "worker-incentives": ["earnings-overview", "Incentives"],
  "worker-incentive-detail": ["earnings-overview", "Incentive details"],
  "my-leads": ["admission-tracker", "My leads"],
  "my-followups": ["admission-tracker", "Follow-ups"],
  "lead-detail": ["admission-tracker", "Enquiry"],
  "worker-messages": ["worker-profile", "My messages"],
  "worker-help": ["worker-profile", "Help"],
  notifications: ["worker-profile", "Notifications"],
};

export function overviewDetail(view: string) {
  return Object.hasOwn(details, view) ? details[view] : undefined;
}

export function overviewSection(view: string): OverviewView | undefined {
  return overviewDetail(view)?.[0] ?? overviewLinks.find(link => link.key === view)?.key;
}
