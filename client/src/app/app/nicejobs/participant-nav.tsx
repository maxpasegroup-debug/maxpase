import { Anchor, Link } from "@client/components/ui/navigation";
import { CalendarCheck, GraduationCap, ListChecks, ChartNoAxesColumn, Wallet, Library, CircleHelp } from "lucide-react";
import { participantSections, participantSection } from "@client/lib/participant-navigation";

const icons = [CalendarCheck, GraduationCap, ListChecks, ChartNoAxesColumn, Wallet, Library, CircleHelp];
export function ParticipantNav({ base, view = "my-day", workspaceId }: { base: string; view?: string; workspaceId?: string }) {
  const Destination = workspaceId ? Anchor : Link;
  const jobsPortal = base === "/gateway" || base === "/sites/jobs/gateway";
  return <nav className="nj-participant-nav" aria-label="Your workspace">{participantSections.map(([key, label], i) => {
    const Icon = icons[i];
    if (jobsPortal && key === "training-resources") {
      return <Destination key={key} href={base + "?view=journey-map"}><Icon size={18} aria-hidden="true"/>Levels</Destination>;
    }
    return <Destination key={key} href={base + "?" + new URLSearchParams({view: key, ...(workspaceId && {workspaceId})})} aria-current={participantSection(view) === key ? "page" : undefined}><Icon size={18} aria-hidden="true" />{label}</Destination>;
  })}</nav>;
}
