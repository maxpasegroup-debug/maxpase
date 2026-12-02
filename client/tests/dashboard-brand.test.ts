import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DashboardShell } from "@client/app/app/nicejobs/dashboard-shell";
import { DirectorWorkspaceShell } from "@client/app/app/nicejobs/director-dashboard";
import { portalPaths, siteById } from "@server/services/portals/sites";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));
vi.mock("@server/view-actions/ssr-function", () => ({ portalLogoutAction: vi.fn() }));

it.each([true, false])("links both dashboard brands to the landing page (local=%s)", local => {
  const paths = portalPaths(siteById("jobs")!, local);
  const shared = { base: paths.gateway, homeHref: paths.home, children: null };
  const participant = createElement(DashboardShell, {
    ...shared, view: "vision", name: "Alex", email: "alex@example.invalid",
    notifications: { status: "AVAILABLE", count: 0, items: [] }
  });
  const director = createElement(DirectorWorkspaceShell, {
    ...shared, groups: [], activeView: "overview", company: "AIRA", division: "Career Hub", query: {}
  });
  for (const dashboard of [participant, director]) {
    const links = renderToStaticMarkup(dashboard).match(/<a\b[^>]*>/g) ?? [];
    const brand = links.find(link => link.includes('aria-label="NICEJOBS home"'));
    expect(brand).toContain(`href="${paths.home}"`);
  }
});

it("renders the active section with only the destinations available in the current division", () => {
  const html = renderToStaticMarkup(createElement(DirectorWorkspaceShell, {
    homeHref: "/", base: "/gateway", company: "AIRA", division: "Career Hub", children: null,
    activeView: "finance-wallets", query: { divisionId: "career", cursor: "previous" },
    groups: [{ key: "incentives", label: "Incentives", entries: [{ view: "finance-wallets", label: "Wallets" }] }],
  }));
  const nav = html.match(/<nav\b[^>]*aria-label="Admin workspaces"[^>]*>(.*?)<\/nav>/)?.[1];
  const activeLink = nav?.match(/<a\b[^>]*aria-current="page"[^>]*>.*?<\/a>/)?.[0];
  expect(activeLink?.replace(/<[^>]+>/g, "")).toBe("Incentives");
  expect(activeLink).toContain('href="/gateway?view=finance-wallets&amp;divisionId=career"');
  expect(nav).not.toContain("<details");
  expect(html).toContain('aria-label="Search admin workspaces"');
  expect(html).not.toContain("Opportunity");
  expect(html).not.toContain("finance-adjustments");
  expect(html).not.toContain("previous");
});

it("opens the section containing a detail view and marks its owning destination", () => {
  const html = renderToStaticMarkup(createElement(DirectorWorkspaceShell, {
    homeHref: "/", base: "/gateway", company: "AIRA", division: "Career Hub", children: null,
    activeView: "finance-statement", query: {},
    groups: [{ key: "incentives", label: "Incentives", entries: [
      { view: "finance-wallets", label: "Wallets" }, { view: "finance-statements", label: "Statements" },
    ] }],
  }));
  const section = html.match(/<details\b[^>]*\bopen=""[^>]*>(.*?)<\/details>/)?.[1];
  expect(section).toMatch(/<summary\b[^>]*>.*?Incentives.*?<\/summary>/);
  const selected = section?.match(/<a\b[^>]*aria-current="location"[^>]*>.*?<\/a>/)?.[0];
  expect(selected).toContain('href="/gateway?view=finance-statements"');
  expect(selected?.replace(/<[^>]+>/g, "")).toBe("Statements");
});
