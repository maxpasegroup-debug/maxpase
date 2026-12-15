import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DashboardShell } from "@client/app/app/nicejobs/dashboard-shell";
import { AppearanceProvider } from "@client/components/ui/appearance";
import { DirectorWorkspaceShell } from "@client/app/app/nicejobs/director-dashboard";
import { AdminThemeProvider } from "@client/app/app/nicejobs/admin-theme";
import { AdminWorkspaceLoading } from "@client/app/app/nicejobs/admin-workspace-state";
import { AdminWorkspacePicker } from "@client/app/app/nicejobs/admin-workspace-picker";
import { adminWorkAreas } from "@client/lib/admin-work-areas";
import { portalPaths, siteById } from "@server/services/portals/sites";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));
vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));

function directorWorkspace(props: ComponentProps<typeof DirectorWorkspaceShell>, savedTheme?: string) {
  return createElement(AdminThemeProvider, { savedTheme, children: createElement(DirectorWorkspaceShell, props) });
}

it.each(["light", "dark"] as const)("renders the participant header switch in the saved %s mode", mode => {
  const dashboard = createElement(DashboardShell, {
    base: "/gateway", homeHref: "/", view: "home", name: "Alex", email: "alex@example.invalid",
    notifications: { status: "AVAILABLE", count: 0, items: [] }, children: null,
  });
  const html = renderToStaticMarkup(createElement(AppearanceProvider, { initialPreference: mode, children: dashboard }));
  const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? "";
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
});

it("opens common admin tasks directly and adapts the work area picker to a restricted role", () => {
  const jobs = { key: "opportunities", label: "Opportunities", entries: [{ view: "templates", label: "Job postings" }] };
  const finance = { key: "incentives", label: "Incentives", entries: [{ view: "finance-wallets", label: "Wallets" }] };
  const render = (groups: typeof jobs[]) => renderToStaticMarkup(createElement(AdminWorkspacePicker, {
    areas: adminWorkAreas(groups, "/admin", { divisionId: "local", cursor: "old" }),
  }));
  const both = render([jobs, finance]);
  expect(both).toContain("Common tasks shortcuts");
  expect(both).toContain('href="/admin?view=templates&amp;divisionId=local"');
  expect(both).toContain('<option value="finance">Finance</option>');
  expect(both).not.toContain("cursor=");
  const limited = render([finance]);
  expect(limited).toContain('href="/admin?view=finance-wallets&amp;divisionId=local"');
  expect(limited).not.toMatch(/Job postings|<select/);
  expect(render([])).toBe("");
});

it.each(["light", "dark"])("renders the admin loading state and dashboard in the saved %s theme before hydration", theme => {
  const loading = renderToStaticMarkup(createElement(AdminThemeProvider, { savedTheme: theme, children: createElement(AdminWorkspaceLoading) }));
  expect(loading).toContain(`data-admin-theme="${theme}"`);
  expect(loading).toContain("Loading admin workspace");
  const workspace = directorWorkspace({ homeHref: "/", base: "/admin", groups: [], activeView: "office-admin",
    company: "AIRA", division: "Career Hub", query: {}, children: null }, theme);
  expect(renderToStaticMarkup(workspace)).toContain(`aria-label="Switch to ${theme === "light" ? "dark" : "light"} theme"`);
});

it("defaults to dark mode and shows one direct link to the authorized onboarding queue", () => {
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
  expect(navigation.match(/href="\/admin\?view=registration-review"/g)).toHaveLength(1);
  expect(navigation).toMatch(/aria-current="page"[^>]*>.*?Onboarding Management/);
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
    homeHref: "/", base: "/gateway", company: "AIRA", division: "Career Hub", children: null,
    activeView: "finance-wallets", query: { divisionId: "career", cursor: "previous" },
    groups: [{ key: "incentives", label: "Incentives", entries: [{ view: "finance-wallets", label: "Wallets" }] }],
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1];
  const activeLink = nav?.match(/<a\b[^>]*aria-current="page"[^>]*>.*?<\/a>/)?.[0];
  expect(activeLink?.replace(/<[^>]+>/g, "")).toBe("Wallets");
  expect(activeLink).toContain('href="/gateway?view=finance-wallets&amp;divisionId=career"');
  expect(nav).not.toContain("<details");
  expect(html).toContain('aria-label="Search admin workspaces"');
  expect(html).not.toContain("Opportunity");
  expect(html).not.toContain("finance-adjustments");
  expect(html).not.toContain("previous");
});

it("opens the current workspace dropdown and marks the list that owns a detail page", () => {
  const html = renderToStaticMarkup(directorWorkspace({
    homeHref: "/", base: "/gateway", company: "AIRA", division: "Career Hub", children: null,
    activeView: "finance-statement", query: {},
    groups: [{ key: "incentives", label: "Incentives", entries: [
      { view: "finance-wallets", label: "Wallets" }, { view: "finance-statements", label: "Statements" },
    ] }, { key: "opportunities", label: "Opportunities", entries: [
      { view: "templates", label: "Job postings" }, { view: "drafts", label: "Draft opportunities" },
    ] }],
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
  const dropdowns = nav.match(/<details\b[^>]*>.*?<\/details>/g) ?? [];
  expect(dropdowns).toHaveLength(2);
  const open = dropdowns.filter(group => /<details\b[^>]*\bopen=""/.test(group));
  expect(open).toHaveLength(1);
  expect(open[0]).toMatch(/<summary\b[^>]*aria-current="location"[^>]*>.*?Finance<\/span>/);
  expect(open[0]).toMatch(/<a\b[^>]*aria-current="location"[^>]*>Statements<\/a>/);
  const names = dropdowns.map(group => group.match(/<details\b[^>]*\bname="([^"]+)"/)?.[1]);
  expect(names[0]).toBeTruthy();
  expect(names[0]).toBe(names[1]);
  const breadcrumb = html.match(/<nav\b[^>]*aria-label="Breadcrumb"[^>]*>(.*?)<\/nav>/)?.[1];
  expect(breadcrumb).toMatch(/<a\b[^>]*href="\/gateway\?view=finance-statements"[^>]*>Statements<\/a>/);
});
