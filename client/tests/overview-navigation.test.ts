import { expect, it } from "vitest";
import { isParticipantDashboardView } from "@client/lib/nicejobs-dashboard";
import { trainingDestination } from "@client/lib/nicejobs-training-navigation";
import { overviewLinks, overviewSection } from "@client/lib/overview-navigation";
import { isNiceJobsControlView } from "@client/lib/nicejobs-control-navigation";

it("routes every sidebar destination to its own participant page", () => {
  expect(new Set(overviewLinks.map(link => link.key)).size).toBe(12);
  expect(overviewLinks.map(link => link.key)).not.toContain("mentor");
  expect(overviewSection("practice-room")).toBe("training-resources");
  for (const { key } of overviewLinks) {
    expect(isParticipantDashboardView(key)).toBe(true);
    expect(isNiceJobsControlView(key, {})).toBe(false);
    expect(overviewSection(key)).toBe(key);
  }
});

it("keeps the matching sidebar section active inside existing participant workflows", () => {
  expect(overviewSection("level-details")).toBe("journey-map");
  expect(overviewSection("apply")).toBe("opportunity-details");
  expect(overviewSection("lead-detail")).toBe("admission-tracker");
  expect(overviewSection("worker-statement")).toBe("earnings-overview");
  expect(isParticipantDashboardView("lead-detail", { control: "boss" })).toBe(false);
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
