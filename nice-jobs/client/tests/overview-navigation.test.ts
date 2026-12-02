import { expect, it } from "vitest";
import { isParticipantDashboardView } from "@client/lib/nicejobs-dashboard";
import { overviewLinks, overviewSection } from "@client/lib/overview-navigation";
import { isNiceJobsControlView } from "@client/lib/nicejobs-control-navigation";

it("routes every sidebar destination to its own participant page", () => {
  expect(new Set(overviewLinks.map(link => link.key)).size).toBe(13);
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
