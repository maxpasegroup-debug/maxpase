import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { useSelectedLayoutSegments } from "next/navigation";
import { AppMotion } from "@client/components/ui/app-motion";
import { DashboardShell } from "@client/app/app/nicejobs/dashboard-shell";
import { AppearanceProvider } from "@client/components/ui/appearance";
import { DirectorWorkspaceShell } from "@client/app/app/nicejobs/director-dashboard";
import { AdminThemeProvider } from "@client/app/app/nicejobs/admin-theme";
import { AdminWorkspaceLoading } from "@client/app/app/nicejobs/admin-workspace-state";
import { OpportunitiesSkeleton, ProfileSkeleton, WorkspaceSkeleton } from "@client/components/ui/loading-skeleton";
import { niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { portalPaths, siteById } from "@server/services/portals/sites";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}), useSearchParams: () => new URLSearchParams(), useSelectedLayoutSegments: vi.fn(),
}));
vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));

function directorWorkspace(props: ComponentProps<typeof DirectorWorkspaceShell>, savedTheme?: string) {
  return createElement(AdminThemeProvider, { savedTheme, children: createElement(DirectorWorkspaceShell, props) });
}

it.each([
  ["Loading Today", createElement(WorkspaceSkeleton, { label: "Loading Today" })],
  ["Loading your profile", createElement(ProfileSkeleton)],
  ["Loading opportunities", createElement(OpportunitiesSkeleton, { label: "Loading opportunities", branded: true })],
] as const)("shows the themed Open Door while announcing %s", (label, skeleton) => {
  const html = renderToStaticMarkup(skeleton);
  expect(html).toContain('role="status"');
  expect(html).toContain(label);
  expect(html.match(/<svg\b[^>]*viewBox="0 0 241 320"[^>]*fill="currentColor"/g)).toHaveLength(1);
});

it.each(["light", "dark"] as const)("renders the participant header switch in the saved %s mode", mode => {
  const dashboard = createElement(DashboardShell, {
    base: "/gateway", homeHref: "/", view: "home", name: "Alex", email: "alex@example.invalid",
    notifications: { status: "AVAILABLE", count: 0, items: [] }, children: null,
  });
  const html = renderToStaticMarkup(createElement(AppearanceProvider, { initialPreference: mode, children: dashboard }));
  const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? "";
  expect(header).toContain("mask-image:url(/images/nicejobs-open-door.png)");
  expect(header).toContain("mask-image:url(/images/nicejobs-open-door-mark.png)");
  const switches = header.match(/<input\b[^>]*role="switch"[^>]*>/g) ?? [];
  expect(switches).toHaveLength(1);
  const [themeSwitch = ""] = switches;
  expect(themeSwitch).toContain('aria-label="Dark mode"');
  expect(themeSwitch.includes('checked=""')).toBe(mode === "dark");
  const bell = header.indexOf('aria-label="Notifications"');
  const switchPosition = header.indexOf(themeSwitch);
  expect(bell).toBeGreaterThan(-1);
  expect(bell).toBeLessThan(switchPosition);
  expect(switchPosition).toBeLessThan(header.indexOf('aria-label="Account menu · Alex"'));
  const accountButton = header.match(/<button\b[^>]*aria-label="Account menu · Alex"[^>]*>[\s\S]*?<\/button>/)?.[0];
  expect(accountButton).toContain(">Alex</span>");
  expect(accountButton).toContain('aria-haspopup="true"');
  expect(header).not.toContain('href="/gateway?view=worker-profile"');
});

it("keeps training and resources out of the admin sidebar, even with older workspace entries", () => {
  const html = renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null,
    query: {}, activeView: "templates", preferenceScope: "director",
    groups: [
      { key: "opportunities", label: "Jobs", entries: [{ view: "templates", label: "Job postings" }] },
      { key: "resources", label: "Resources", entries: [{ view: "content-management", label: "Content library" }] },
      { key: "participants", label: "Participants", entries: [{ view: "training-management", label: "Training" },
        { view: "my-reviews", label: "Assigned training reviews" }, { view: "onboarding", label: "Orientation and OJT" }] },
    ],
  }));
  expect(html).toContain("Job postings");
  expect(html).not.toMatch(/Training &amp; resources|Content library|Assigned training reviews|Orientation and OJT|workspaces\/training-management/);
});

it.each(["templates", "drafts", "published"])("keeps Job postings selected in the sidebar for %s", activeView => {
  const render = (views: string[]) => renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null,
    query: { divisionId: "career" }, activeView, preferenceScope: "director",
    groups: [{ key: "opportunities", label: "Opportunities", entries: views.map(view => ({ view, label: view === "templates" ? "Job postings" : view })) }],
  }));
  const html = render(["templates", "drafts", "published"]);
  const sidebar = html.match(/<nav[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
  const links = sidebar.match(/<a\b[^>]*>/g) ?? [];
  expect(links).toHaveLength(1);
  expect(links[0]).toContain('href="/admin/workspaces/templates?divisionId=career"');
  expect(links[0]).toContain('aria-current="page"');
  expect(html).toContain('aria-label="Pin Job postings to sidebar"');
  expect(html).toContain('<span aria-current="page">Job postings</span>');
  const limited = render([activeView]);
  expect(limited).toContain(`/workspaces/${activeView}?divisionId=career`);
  expect(limited).toContain('aria-current="page"');
});

it("keeps overview as the daily entry while preserving the full work queue for queue-only roles", () => {
  const group = (view: string) => ({ key: view === "office-admin" ? "office" : "reports", label: view, entries: [{view, label: view}] });
  const render = (views: string[]) => renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null, activeView: "workforce-command",
    groups: views.map(group), query: { divisionId: "career" },
  })).match(/<nav[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
  const full = render(["office-admin", "workforce-command"]);
  expect(full).toContain('/workspaces/office-admin?divisionId=career');
  expect(full).toContain('aria-current="location"');
  expect(full).not.toContain('/workspaces/workforce-command');
  const queue = render(["workforce-command"]);
  expect(queue).toContain('/workspaces/workforce-command?divisionId=career');
  expect(queue).toMatch(/aria-current="page"[^>]*>.*?Work queue/);
});

it.each(["light", "dark"])("renders the admin loading state and dashboard in the saved %s theme before hydration", theme => {
  const loading = renderToStaticMarkup(createElement(AdminThemeProvider, { savedTheme: theme, children: createElement(AdminWorkspaceLoading) }));
  expect(loading).toContain(`data-admin-theme="${theme}"`);
  expect(loading).toContain("Loading admin workspace");
  const workspace = directorWorkspace({ homeHref: "/", base: "/admin", groups: [], activeView: "office-admin",
    company: "AIRA", division: "Career Hub", query: {}, children: null }, theme);
  expect(renderToStaticMarkup(workspace)).toContain(`aria-label="Switch to ${theme === "light" ? "dark" : "light"} theme"`);
});

it.each([false, true])("shows just the opening door when the admin panel loads (inline %s)", inline => {
  vi.mocked(useSelectedLayoutSegments).mockReturnValueOnce(inline
    ? ["sites", "jobs", "admin", "workspaces", "templates"] : ["sites", "jobs", "admin"]);
  const html = renderToStaticMarkup(createElement(AppMotion, { children: createElement(AdminWorkspaceLoading, { inline }) }));
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain("Loading admin workspace");
  expect(html.match(/<svg\b/g)).toHaveLength(1);
  expect(html).toContain('aria-hidden="true"');
  expect(html.includes('data-inline="true"')).toBe(inline);
  expect(html).not.toMatch(/data-launch-splash|<i\b|Loading…/);
});

it("keeps the regular launch animation on the participant gateway", () => {
  vi.mocked(useSelectedLayoutSegments).mockReturnValue(["sites", "jobs", "gateway"]);
  const html = renderToStaticMarkup(createElement(AppMotion, { children: null }));
  expect(html).toContain("data-launch-splash");
  expect(html).toContain("Loading…");
});

it("shows all authorized People & support destinations and retains specialist-only access", () => {
  const group = niceJobsControlGroups.find(section => section.key === "participants")!;
  const entries = group.entries.map(([view, label]) => ({ view, label }));
  const render = (authorized: typeof entries) => renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null,
    groups: [{ ...group, entries: authorized }], activeView: "monthly-activity-plans", query: { divisionId: "career" },
  }));
  const html = render(entries);
  const nav = html.match(/<nav[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
  const people = nav.match(/<summary[^>]*aria-current="location"[^>]*>.*?People &amp; support<\/span>.*?<\/details>/)?.[0] ?? "";
  expect([...people.matchAll(/href="\/admin\/workspaces\/([^?"]+)/g)].map(match => match[1])).toEqual([
    "registration-review", "registered-participants", "participant-support-queue", "active-workforce",
    "monthly-activity-plans", "activation", "lead-pool", "pips",
  ]);
  expect(html).toContain('<span aria-current="page">Monthly activity plans</span>');
  const specialist = render(entries.filter(entry => entry.view === "monthly-activity-plans"));
  expect(specialist).toContain('href="/admin/workspaces/monthly-activity-plans?divisionId=career"');
  expect(specialist).not.toContain("/workspaces/registered-participants");
});

it("defaults to dark mode and shows one registration review link under People & support", () => {
  const html = renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null, query: {},
    activeView: "registration-review", groups: [{ key: "participants", label: "Participants", entries: [
      { view: "registration-review", label: "Onboarding Management" },
      { view: "registered-participants", label: "Registered participants" },
    ] }],
  }));
  expect(html).toContain('data-admin-theme="dark"');
  const accountLabel = 'aria-label="Account menu for Account"';
  expect(html.split(accountLabel)).toHaveLength(2);
  expect(html.match(/<header\b[^>]*>(.*?)<\/header>/)?.[1]).toContain(accountLabel);
  const navigation = html.match(/<nav\b[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
  expect(navigation.match(/href="\/admin\/workspaces\/registration-review"/g)).toHaveLength(1);
  expect(navigation).toContain("People &amp; support");
  expect(navigation).toMatch(/aria-current="page"[^>]*>Registration reviews/);
});

it.each(["journey-map", "level-details", "job-details", "lessons", "live-sessions", "level-leads", "share-resources", "worker-help", "worker-profile"])("keeps help global and job tools and profile out of the sidebar on %s", view => {
  const html = renderToStaticMarkup(createElement(DashboardShell, {
    base: "/gateway", homeHref: "/", levelWorkspace: true, view, name: "Alex", email: "alex@example.invalid",
    notifications: { status: "AVAILABLE", count: 0, items: [] }, children: null,
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Quick navigation"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect(nav).not.toMatch(/Live Sessions|live-sessions|My Leads|Marketing Kit|level-leads|share-resources|Profile|worker-profile/);
  expect(nav.match(/Get Help/g)).toHaveLength(1);
  expect(nav).toContain('href="/gateway?view=worker-help"');
  expect(nav).not.toContain("tool=worker-help");
  if (view === "worker-profile") {
    expect(nav).not.toContain("aria-current");
    expect(html).toContain('aria-label="Account menu · Alex"');
    expect(html).toContain(">Profile</span>");
  } else {
    expect(nav).toContain('aria-current="' + (view === "journey-map" || view === "worker-help" ? "page" : "location") + '"');
  }
});

it.each(["earnings-overview", "vision", "progress-30", "monthly-review"])("highlights only My Earnings in the jobs sidebar for %s", view => {
  const html = renderToStaticMarkup(createElement(DashboardShell, {
    base: "/gateway", homeHref: "/", levelWorkspace: true, view, name: "Alex", email: "alex@example.invalid",
    notifications: { status: "AVAILABLE", count: 0, items: [] }, children: null,
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Quick navigation"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect(nav).not.toMatch(/My Earning Plan|30-Day Progress|view=vision|view=progress-30/);
  const current = nav.match(/<a\b[^>]*aria-current="(?:page|location)"[^>]*>/g) ?? [];
  expect(current).toHaveLength(1);
  expect(current[0]).toContain('href="/gateway?view=earnings-overview"');
  if (view !== "earnings-overview") expect(html).toMatch(/aria-label="Breadcrumb"[^>]*>.*?view=earnings-overview"[^>]*>My Earnings/);
});

it.each([true, false])("links both dashboard brands to the landing page (local=%s)", local => {
  const paths = portalPaths(siteById("jobs")!, local);
  const shared = { base: paths.gateway, homeHref: paths.home, children: null };
  const participant = createElement(DashboardShell, {
    ...shared, view: "vision", name: "Alex", email: "alex@example.invalid",
    notifications: { status: "AVAILABLE", count: 0, items: [] }
  });
  const director = directorWorkspace({
    ...shared, groups: [], activeView: "overview", company: "AIRA", division: "Career Hub", query: {}
  });
  for (const dashboard of [participant, director]) {
    const links = renderToStaticMarkup(dashboard).match(/<a\b[^>]*>/g) ?? [];
    const brand = links.find(link => link.includes('aria-label="NICEJOBS home"'));
    expect(brand).toContain(`href="${paths.home}"`);
  }
});

it("renders the active section with only the destinations available in the current division", () => {
  const html = renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null,
    activeView: "finance-wallets", query: { divisionId: "career", cursor: "previous" },
    groups: [{ key: "incentives", label: "Incentives", entries: [{ view: "finance-wallets", label: "Wallets" }] }],
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1];
  const activeLink = nav?.match(/<a\b[^>]*aria-current="page"[^>]*>.*?<\/a>/)?.[0];
  expect(activeLink?.replace(/<[^>]+>/g, "")).toBe("Wallets");
  expect(activeLink).toContain('href="/admin/workspaces/finance-wallets?divisionId=career"');
  expect(nav).not.toContain("<details");
  expect(html).toContain('aria-label="Search admin workspaces"');
  expect(html).not.toContain("Opportunity");
  expect(html).not.toContain("finance-adjustments");
  expect(html).not.toContain("previous");
});

it("opens the current workspace dropdown and marks the list that owns a detail page", () => {
  const html = renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/admin", company: "AIRA", division: "Career Hub", children: null,
    activeView: "finance-statement", query: {},
    groups: [{ key: "incentives", label: "Incentives", entries: [
      { view: "finance-wallets", label: "Wallets" }, { view: "finance-statements", label: "Statements" },
    ] }, { key: "opportunities", label: "Opportunities", entries: [
      { view: "templates", label: "Job postings" }, { view: "applications", label: "Applications" },
    ] }],
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
  const dropdowns = nav.match(/<details\b[^>]*>.*?<\/details>/g) ?? [];
  expect(dropdowns).toHaveLength(2);
  const open = dropdowns.filter(group => /<details\b[^>]*\bopen=""/.test(group));
  expect(open).toHaveLength(1);
  expect(open[0]).toMatch(/<summary\b[^>]*aria-current="location"[^>]*>.*?Earnings &amp; payouts<\/span>/);
  expect(open[0]).toMatch(/<a\b[^>]*aria-current="location"[^>]*>Statements<\/a>/);
  const names = dropdowns.map(group => group.match(/<details\b[^>]*\bname="([^"]+)"/)?.[1]);
  expect(names[0]).toBeTruthy();
  expect(names[0]).toBe(names[1]);
  const breadcrumb = html.match(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>(.*?)<\/nav>/)?.[1];
  expect(breadcrumb).toMatch(/<a\b[^>]*href="\/admin\/workspaces\/finance-statements"[^>]*>Statements<\/a>/);
});
