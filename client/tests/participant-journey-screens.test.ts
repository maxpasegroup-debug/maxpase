import { createElement } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { MissionList, type MissionSummary } from "@client/app/app/nicejobs/overview-journey-missions";
import { TodayDashboard } from "@server/views/app/nicejobs/today-dashboard";
import { OverviewJourney } from "@server/views/app/nicejobs/overview-journey";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

const filters = vi.hoisted(() => new URLSearchParams());
vi.mock("server-only", () => ({}));
vi.mock(import("next/navigation"), async original => {
  const navigation = await original();
  return { ...navigation, useSearchParams: () => new navigation.ReadonlyURLSearchParams(filters) };
});
const base = "/sites/jobs/gateway";
const today = "2026-12-10";
const mission: MissionSummary = { key: "one", title: "Meet the team", subtitle: "Orientation", group: "learn",
  href: base + "?view=mission-details", due: today, completed: false, completedDay: null };
const renderMissions = (missions: MissionSummary[], showPractice = false) => renderToStaticMarkup(createElement(MissionList,
  { base, userId: "learner", today, missions, showPractice, tab: "all", truncated: false }));

it("labels mission dates according to the event and keeps optional practice undated", () => {
  expect(renderMissions([mission])).toContain("Due 10 Dec 2026");
  expect(renderMissions([{ ...mission, scheduled: true }])).toContain("Scheduled 10 Dec 2026");
  expect(renderMissions([{ ...mission, completed: true, completedDay: "2026-12-09" }])).toContain("Completed 9 Dec 2026");
  expect(renderMissions([], true)).not.toContain("<time");
});

it("counts upcoming missions in the appropriate tabs without showing the daily practice card", () => {
  const upcoming = renderMissions([{ ...mission, due: "2026-12-11" }]);
  expect(upcoming).toContain("Today (0)");
  expect(upcoming).toContain("This Week (1)");
  expect(upcoming).toContain("All missions (1)");
  expect(upcoming).not.toContain("Current streak");
});

it("counts only matching missions when filtering by status", () => {
  filters.set("status", "Locked");
  try {
    const html = renderMissions([mission]);
    expect(html).toContain("No missions match these filters.");
    expect(html).toContain("All missions (0)");
  } finally { filters.delete("status"); }
});

it("only shows monthly goal progress when earnings are known, including a verified zero", () => {
  const props = { base, name: "Participant", greeting: "Welcome", intro: "Level 1", target: 10000,
    earned: null, remaining: null, percentage: null, admissionLabel: "Temporarily unavailable", title: "Open training",
    description: "Continue your level.", button: "Continue", missionHref: base + "?view=journey-map" };
  const unavailable = renderToStaticMarkup(createElement(TodayDashboard, props));
  expect(unavailable).toContain("Your progress will appear when earnings are posted.");
  expect(unavailable).toContain("?view=vision");
  expect(unavailable).not.toMatch(/my-applications|My applications|view=apply/);
  expect(unavailable).toContain("?view=journey-map");
  expect(unavailable).not.toContain("Goal reached");
  const zero = renderToStaticMarkup(createElement(TodayDashboard, { ...props, earned: 0n, remaining: 1000000n, percentage: 0 }));
  expect(zero).toContain("Goal reached");
  expect(zero).toContain("0%");
});

it("preserves mission filters on retry and withholds progress when the workspace read fails", async () => {
  const props = { base, userId: "learner", view: "missions", worker: false, realm: "jobs", query: { tab: "all", status: "Locked" },
    context: { account: { timezone: "UTC" }, navigation: { status: "UNAVAILABLE", data: null } },
  } as unknown as OverviewPageProps;
  const stream = await renderToReadableStream(createElement(OverviewJourney, props));
  await stream.allReady;
  const html = await new Response(stream).text();
  expect(html).toContain("Retry mission list");
  expect(html).toContain("?view=missions&amp;tab=all&amp;status=Locked");
  expect(html).not.toContain("Current streak");
  expect(html).not.toContain("self-guided practice");
});

it("shows each workspace shortcut once and keeps its counts when missions are up to date", () => {
  const html = renderToStaticMarkup(createElement(TodayDashboard, {
    base, name: "Participant", greeting: "Welcome", intro: "Level 2", target: null,
    earned: null, remaining: null, percentage: null, title: "Up to date", description: "",
    missionHref: base + "?view=missions", button: "View missions", pipeline: "3 open enquiries",
  }));
  for (const view of ["missions", "level-leads", "share-resources", "progress-30"]) {
    expect(html.split('href="' + base + '?view=' + view + '"')).toHaveLength(2);
  }
  expect(html).not.toMatch(/view=opportunities|view=my-applications/);
  expect(html).toContain("3 open enquiries");
});
