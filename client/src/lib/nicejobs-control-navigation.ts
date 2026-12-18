export const workforceReadPermissions = ["nicejobs.workspace.read", "person.read"] as const;

export const niceJobsControlGroups = [
  {
    key: "office",
    label: "Office Admin",
    entries: [
      ["office-admin", "Overview", "nicejobs.command.read"],
      ["admin-search", "Search records", "nicejobs.command.read"],
      ["admin-notifications", "My notifications", "nicejobs.command.read", "notification.read"],
      ["staff-access", "Staff access", "nicejobs.command.read", "membership.read", "person.read"],
      ["admin-permissions", "Admin permissions", "nicejobs.staff.access.manage"],
    ],
  },
  {
    key: "companies",
    label: "Organization directory",
    entries: [
      [
        "founder-companies",
        "Organization directory",
        "nicejobs.command.read",
      ],
    ],
  },
  {
    key: "programmes",
    label: "Products & Programmes",
    entries: [
      ["founder-programmes", "Products and programmes", "nicejobs.job.read"],
    ],
  },
  {
    key: "resources",
    label: "Resources",
    entries: [
      ["admin-communications", "Participant communications", "nicejobs.knowledge.read"],
      ["content-management", "Content library", "nicejobs.knowledge.read"],
    ],
  },
  {
    key: "opportunities",
    label: "Opportunities",
    entries: [
      ["templates", "Job postings", "nicejobs.job.read"],
      ["drafts", "Draft opportunities", "nicejobs.job.read"],
      ["published", "Published opportunities", "nicejobs.job.read"],
      ["programme-management", "Journey and missions", "nicejobs.job.read", "nicejobs.onboarding.read"],
    ],
  },
  {
    key: "incentives",
    label: "Incentives",
    entries: [
      ["finance-policies", "Incentive rules", "nicejobs.finance.policy.read"],
      [
        "finance-incentives",
        "Incentive decisions",
        "nicejobs.finance.incentive.read",
      ],
      ["finance-wallets", "Wallets", "nicejobs.finance.wallet.read"],
      [
        "finance-settlements",
        "Settlement reviews",
        "nicejobs.finance.settlement.read",
      ],
      ["finance-statements", "Statements", "nicejobs.finance.settlement.read"],
      ["finance-adjustments", "Corrections", "nicejobs.finance.wallet.adjust"],
      ["finance-payouts", "Payout intents", "nicejobs.finance.payout.read"],
    ],
  },
  {
    key: "participants",
    label: "Participants",
    entries: [
      ["registration-review", "Onboarding Management", "nicejobs.application.read", "nicejobs.management.review"],
      ["registered-participants", "Registered participants", "nicejobs.command.read", "audit.read", "person.read"],
      ["participant-support-queue", "Participant support", "operations.process"],
      ["active-workforce", "People and goals", ...workforceReadPermissions],
      ["monthly-activity-plans", "Monthly activity plans", ...workforceReadPermissions, "nicejobs.work.manage", "task.read", "task.manage"],
      ["onboarding", "Orientation and OJT", "nicejobs.onboarding.read"],
      [
        "training-management",
        "Training",
        "nicejobs.onboarding.read",
      ],
      ["my-reviews", "Assigned training reviews", "nicejobs.ojt.review"],
      ["activation", "Ready for activation", "nicejobs.worker.activate"],
      ["lead-pool", "Leads and follow-ups", "nicejobs.lead.pool.read"],
      ["pips", "Improvement plans", "nicejobs.pip.read"],
    ],
  },
  {
    key: "admissions",
    label: "Admissions",
    entries: [
      ["programme-admissions", "Programme admissions", "nicejobs.staff.access.manage"],
      ["applications", "Applications and offers", "nicejobs.application.read"],
      [
        "finance-exceptions",
        "Reconciliation exceptions",
        "nicejobs.finance.reconcile",
      ],
    ],
  },
  {
    key: "reports",
    label: "Reports",
    entries: [
      ["admin-reports", "Analytics and reports", "nicejobs.command.read"],
      ["admin-audit", "Audit history", "nicejobs.command.read", "audit.read"],
      ["workforce-command", "Needs attention", "nicejobs.command.read"],
      ["performance", "Performance and reports", "nicejobs.performance.read"],
      [
        "workforce-exceptions",
        "Exceptions and ownership",
        "nicejobs.exception.read",
      ],
      [
        "boss-system",
        "System and launch readiness",
        "nicejobs.command.read",
      ],
      ["intro-video", "Introduction media", "nicejobs.command.read"],
      [
        "automation-workflows",
        "Reviewed workflows",
        "nicejobs.automation.read",
      ],
      ["automation-runs", "Execution history", "nicejobs.automation.read"],
    ],
  },
] as const;

type SidebarView = (typeof niceJobsControlGroups)[number]["entries"][number][0];
// Staff often search for a task or a module name instead of its sidebar label.
const workspaceTerms: Partial<Record<SidebarView, string>> = {
  "office-admin": "executive dashboard overview KPIs",
  "registered-participants": "participant management directory",
  "registration-review": "onboarding management registration review applications consent",
  onboarding: "orientation and OJT on the job training practical training",
  "workforce-command": "work queue needs attention",
  templates: "opportunity management post publish job posting vacancies roles agreement set up launch jobs academic advisor defence career mentor arrange reorder journey levels lessons live sessions schedule completion deadlines days programme admissions verify verification training resources materials content library practice tasks reviews orientation OJT",
  "programme-management": "mission task builder small jobs unlock requirements",
  "active-workforce": "assign small job participant task manager",
  "training-management": "learning training management courses lessons quizzes",
  "monthly-activity-plans": "daily activities monthly plans recurring tasks",
  "lead-pool": "enquiry CRM management counselling follow-ups",
  applications: "admissions applications offers applicants review interviews recruitment",
  "finance-policies": "incentive policy management milestones",
  "finance-wallets": "earnings financial ledger wallet transactions balances award job bonus",
  "finance-adjustments": "corrections adjustments review approve post job bonus",
  "finance-payouts": "payout management transfer reconciliation",
  "admin-reports": "analytics reports export CSV PDF",
  "content-management": "content resource management approved materials upload files links",
  "admin-communications": "notifications communication participant messages",
  "participant-support-queue": "support dispute management tickets",
  "staff-access": "staff roles permissions management access",
  "admin-permissions": "NICEJOBS owner platform permissions finance",
  "boss-system": "system settings health launch readiness",
  "admin-audit": "system settings audit logs history",
};

export function matchesControlWorkspace(group: string, entry: { view: string; label: string }, search: string) {
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const originalGroup = niceJobsControlGroups.find(section => section.entries.some(([view]) => view === entry.view));
  const terms = normalize([group, originalGroup?.key === "admissions" || originalGroup?.key === "resources" ? "" : originalGroup?.label, entry.label, entry.view, workspaceTerms[entry.view as SidebarView]].join(" "));
  return normalize(search).split(" ").filter(word => word !== "and").every(word => terms.includes(word));
}

const detailParents: Record<string, SidebarView> = {
  "worker-detail": "active-workforce",
  "lead-detail": "lead-pool",
  "lead-policies": "lead-pool",
  "performance-detail": "performance",
  "performance-frameworks": "performance",
  "performance-evidence": "performance",
  "pip-detail": "pips",
  "knowledge-detail": "content-management",
  "finance-incentive-detail": "finance-incentives",
  "finance-statement": "finance-statements",
  "finance-ledger": "finance-wallets",
  "automation-detail": "automation-workflows",
  workforce: "active-workforce",
};

export function niceJobsSidebarView(view: string) {
  return Object.hasOwn(detailParents, view) ? detailParents[view] : view;
}

// The corporate console still uses these workspaces. The jobs portal manages lessons on the posting.
export function isJobTrainingView(view: string) {
  return ["training-management", "onboarding", "my-onboarding", "my-reviews", "content-management", "knowledge-detail"].includes(view);
}

export function jobTrainingRedirect(base: string, view: string, query: Record<string, string | string[] | undefined>) {
  const message = (view === "content-management" || view === "knowledge-detail") && query.kind === "COMMUNICATION";
  return niceJobsAdminWorkspaceHref(base, message ? "admin-communications" : "templates", {
    companyId: typeof query.companyId === "string" ? query.companyId : undefined,
    divisionId: typeof query.divisionId === "string" ? query.divisionId : undefined,
    // A content version or an enrollment reference is not a job version.
    versionId: message && typeof query.versionId === "string" ? query.versionId : undefined,
  });
}
export function niceJobsControlGroup(view: string) {
  const destination = niceJobsSidebarView(view);
  return niceJobsControlGroups.find(group => group.entries.some(([key]) => key === destination))?.key ?? null;
}

type ControlGroup = { key: string; entries: { view: string }[] };

export function resolveControlWorkspace<T extends ControlGroup>(
  groups: T[], requested: string | undefined, defaultView: string,
) {
  const preferred = groups.some(group => group.entries.some(entry => entry.view === defaultView));
  const view = requested ?? (preferred ? defaultView : groups[0]?.entries[0]?.view);
  if (!view) return null;
  const registered = niceJobsControlGroups.find(group => group.entries.some(([key]) => key === view));
  const current = groups.find(group => group.key === niceJobsControlGroup(view));
  if (!current || (registered && !current.entries.some(entry => entry.view === view))) return null;
  // Detail views also require their owning service to authorize the individual record.
  return { view, current };
}

export function isNiceJobsControlView(
  view: string,
  query: Record<string, string | string[] | undefined>,
) {
  // Send legacy staff bookmarks through the admin entry and its authorized landing page.
  if (view === "mentor-control" || view === "admissions" || view === "job-setup") return true;
  if (view === "lead-detail") return query.control === "boss";
  if (view === "knowledge-detail") return query.management === "true";
  return niceJobsControlGroup(view) !== null;
}
export function niceJobsControlHref(
  base: string,
  view: string,
  query: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams({ view });
  // Record IDs, cursors and state filters belong to the old destination, not the new section.
  for (const key of ["companyId", "divisionId"])
    if (typeof query[key] === "string" && query[key])
      params.set(key, query[key]);
  return `${base}?${params}`;
}
// The path identifies the workspace; the query identifies records and filters inside it.
export function niceJobsAdminWorkspaceHref(base: string, view: string, query: URLSearchParams | Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams(query instanceof URLSearchParams ? query : undefined);
  if (!(query instanceof URLSearchParams)) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue;
      for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
    }
  }
  params.delete("view");
  params.delete("_rsc");
  const path = base + "/workspaces/" + encodeURIComponent(view);
  return params.size ? path + "?" + params : path;
}

export function niceJobsControlRecordHref(
  base: string,
  href: string,
  companyId: string,
) {
  const target = new URL(href, "http://nicejobs.local");
  if (
    target.origin !== "http://nicejobs.local" ||
    target.pathname !== "/app/nicejobs"
  )
    return null;
  target.pathname = base;
  target.searchParams.set("companyId", companyId);
  if (target.searchParams.get("view") === "lead-detail")
    target.searchParams.set("control", "boss");
  return target.pathname + target.search + target.hash;
}
