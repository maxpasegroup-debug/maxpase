import { ChartPie } from "lucide-react";
import { Feedback } from "@client/components/ui/feedback";
import { ApplicationStatusBars } from "@client/app/app/nicejobs/profile-charts";
import { applicationService } from "@server/services/nicejobs/applications";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { ProfileSetting } from "./participant-profile";

const stages = [
  { key: "draft", label: "Drafts" },
  { key: "active", label: "In progress" },
  { key: "offer", label: "Offers" },
  { key: "closed", label: "Closed" }
] as const;

export async function ProfileApplicationChart({ userId }: { userId: string }) {
  const applications = await dashboardRead(() => applicationService.list(userId, true, { recent: true, limit: 25 }));
  let chart;
  if (applications.status !== "AVAILABLE") {
    chart = <Feedback>Application activity is currently unavailable.</Feedback>;
  } else {
    const { records, hasMore } = applications.data;
    const counts = { draft: 0, active: 0, offer: 0, closed: 0 };
    for (const { status } of records) {
      if (status === "DRAFT") counts.draft++;
      else if (["OFFER", "OFFER_ACCEPTED"].includes(status)) counts.offer++;
      else if (["CLOSED", "WITHDRAWN", "REJECTED", "OFFER_DECLINED"].includes(status)) counts.closed++;
      else counts.active++;
    }
    chart = <figure className="m-0 min-w-0">
      <div className="flex items-baseline gap-2"><strong className="text-3xl font-bold tracking-tight">{records.length}</strong><span className="text-sm text-[var(--nj-muted)]">{records.length === 1 ? "application" : "applications"}</span></div>
      <ApplicationStatusBars labels={stages.map(stage => stage.label)} counts={stages.map(stage => counts[stage.key])} />
      <dl className="sr-only">{stages.map(stage => <div key={stage.key}><dt>{stage.label}</dt><dd>{counts[stage.key]}</dd></div>)}</dl>
      <figcaption className="text-xs text-[var(--nj-muted)]">{hasMore ? "Status of your 25 most recent applications." : records.length ? "Current status of your applications." : "Your applications will appear here when you start applying."}</figcaption>
    </figure>;
  }
  return <ProfileSetting id="profile-applications-title" title="Application activity" icon={<ChartPie size={20} />}>{chart}</ProfileSetting>;
}
