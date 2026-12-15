import { niceJobsAdminWorkspaceHref } from "./nicejobs-control-navigation";

type Entry = { view: string; label: string };
export type AdminGroup = { key: string; label: string; entries: Entry[] };

export const adminWorkspaceLabels = {
  "registration-review": "Registration reviews",
  onboarding: "Job orientation & practical training",
  "workforce-command": "Work queue",
} as const;
const labelsByView = new Map<string, string>(Object.entries(adminWorkspaceLabels));

export function adminWorkspaceLabel(view: string, fallback: string) {
  return labelsByView.get(view) ?? fallback;
}

const areas = [
  { key: "daily", label: "Daily work", groups: [], views: ["office-admin", "workforce-command"] },
  { key: "jobs", label: "Jobs & applications", groups: ["opportunities", "admissions"], views: [] },
  { key: "people", label: "People & support", groups: ["participants"], views: [] },
  { key: "learning", label: "Training & resources", groups: ["resources"], views: ["onboarding", "training-management", "my-reviews", "intro-video"] },
  { key: "finance", label: "Earnings & payouts", groups: ["incentives"], views: ["finance-exceptions"] },
  { key: "reports", label: "Reports", groups: ["reports"], views: [] },
  { key: "settings", label: "Settings", groups: ["office", "companies", "programmes"], views: ["admin-audit", "boss-system", "automation-workflows", "automation-runs"] },
];

// Group the destinations already authorized by the server. Unclassified workspaces
// retain their original section so they stay reachable as new views are added.
export function adminWorkAreas(groups: AdminGroup[], base: string, query: Record<string, string | string[] | undefined>) {
  type Destination = Entry & { href: string };
  const scope = {
    companyId: typeof query.companyId === "string" ? query.companyId : undefined,
    divisionId: typeof query.divisionId === "string" ? query.divisionId : undefined,
  };
  const sections = new Map(areas.map(area => [area.key, { key: area.key, label: area.label, entries: [] as Destination[] }]));
  for (const group of groups) {
    for (const entry of group.entries) {
      const area = areas.find(item => item.views.includes(entry.view)) ?? areas.find(item => item.groups.includes(group.key)) ?? group;
      let section = sections.get(area.key);
      if (!section) {
        section = { key: area.key, label: area.label, entries: [] };
        sections.set(area.key, section);
      }
      section.entries.push({ ...entry, label: adminWorkspaceLabel(entry.view, entry.label), href: niceJobsAdminWorkspaceHref(base, entry.view, scope) });
    }
  }
  return [...sections.values()].filter(section => section.entries.length > 0);
}
