import { overviewSection } from "./overview-navigation";

export function isParticipantDashboardView(
  view?: string,
  query: Record<string, unknown> = {},
) {
  if (query.control === "boss" || query.management === "true") return false;
  return !view || view === "search" || overviewSection(view) !== undefined;
}
