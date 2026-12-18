import { expect, it } from "vitest";
import { isParticipantDashboardView } from "@client/lib/nicejobs-dashboard";
import { trainingDestination } from "@client/lib/nicejobs-training-navigation";
import { overviewLinks, overviewSection, primaryLinks, secondaryGroups } from "@client/lib/overview-navigation";
import { isNiceJobsControlView } from "@client/lib/nicejobs-control-navigation";

it("gives the quick navigation and secondary menu distinct, routable destinations", () => {
  expect(primaryLinks.map(link => link.shortLabel)).toEqual(["Today", "Journey", "Missions", "Earnings", "Profile"]);
  const keys = overviewLinks.map(link => link.key);
  expect(new Set(keys).size).toBe(keys.length);
  for (const group of secondaryGroups) expect(group.links.length).toBeGreaterThan(0);
  expect(keys).not.toContain("opportunity-details");
  expect(overviewSection("practice-room")).toBe("training-resources");
  for (const { key } of overviewLinks) {
    expect(isParticipantDashboardView(key)).toBe(true);
    expect(isNiceJobsControlView(key, {})).toBe(false);
    expect(overviewSection(key)).toBe(key);
  }
});

it("keeps the matching sidebar section active inside existing participant workflows", () => {
  expect(overviewSection("level-details")).toBe("journey-map");
  for (const view of ["opportunity-details", "opportunity-agreement", "apply", "my-applications", "job-space"]) {
    expect(overviewSection(view)).toBe("journey-map");
    expect(isParticipantDashboardView(view)).toBe(true);
  }
  expect(overviewSection("lead-detail")).toBe("admission-tracker");
  expect(overviewSection("worker-statement")).toBe("earnings-overview");
  expect(isParticipantDashboardView("lead-detail", { control: "boss" })).toBe(false);
  expect(isParticipantDashboardView("worker-pip", { management: "true" })).toBe(false);
  for (const view of ["worker-performance-detail", "worker-performance-evidence", "worker-pips", "worker-pip", "search"]) {
    expect(isParticipantDashboardView(view)).toBe(true);
  }
  for (const view of ["worker-performance-missing", "worker-pipeline", "toString"]) {
    expect(isParticipantDashboardView(view)).toBe(false);
  }
});

it("keeps one training home per role and preserves enrollment and review drill-downs", () => {
  for (const alias of ["my-onboarding", "worker-training"]) {
    expect(trainingDestination(alias, {})).toBe("training-resources");
    expect(trainingDestination(alias, { reference: "existing-enrollment" })).toBe("my-onboarding");
    expect(trainingDestination(alias, { section: "records" })).toBe("my-onboarding");
  }
  expect(trainingDestination("training-management", { divisionId: "area", lessonAfter: "cursor" })).toBe("training-management");
  expect(trainingDestination("training-management", { queue: "OVERDUE", divisionId: "area" })).toBe("onboarding");
  expect(trainingDestination("my-reviews", { reference: "assigned-review" })).toBe("my-reviews");
});
