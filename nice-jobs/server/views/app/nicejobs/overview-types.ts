import type { participantDashboard } from "@server/services/nicejobs/participant-dashboard";

export type OverviewPageProps = {
  view: string;
  base: string;
  userId: string;
  context: Awaited<ReturnType<typeof participantDashboard.context>>;
  worker: boolean;
  realm: "jobs" | "corporate";
  query: Record<string, string | string[] | undefined>;
};
