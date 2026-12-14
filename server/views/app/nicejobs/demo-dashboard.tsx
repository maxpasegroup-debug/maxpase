import { demoWorkspaceLabel } from "@server/services/demo/workspace-label";
import { trackerHref } from "./demo-admissions";
import { DemoCalendar, DemoNotices, DemoProfileEditor, DemoSupportRequests } from "./demo-participant-activity";
import { demoProfile, recommendedMission } from "@demo/participant-activity";
import { DemoAssignments, DemoOpportunities, DemoSearch, DemoShareResources } from "./demo-opportunity-hub";
import { cookies } from "@server/http/context";
import { LaunchDemo, ScenarioControls } from "@admin/scenario-controls";
import { DashboardShell } from "@client/app/app/nicejobs/dashboard-shell";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { Bell, CircleHelp, FileCheck2, Languages, UserRound } from "lucide-react";
import { demoCookie } from "@server/services/demo/access";
import { readDemoSession } from "@server/services/demo/storage";
import { exitDemoAction } from "@server/view-actions/ssr-function";
import { derive } from "@demo/engine";
import { participant, opportunities } from "@demo/catalog";
import { TodayDashboard } from "./today-dashboard";
import { OverviewSupport } from "./overview-support";
import { DemoJourney } from "./demo-journey";
import { DemoAdmissions, DemoEarnings, DemoPlan, type DemoViewProps } from "./demo-finance";
import { AccountOverview } from "./account-overview";
import { ProfileSetting } from "./participant-profile";
import ui from "@client/app/app/nicejobs/overview.module.css";
import profile from "@client/app/app/nicejobs/participant-profile.module.css";

type Query = DemoViewProps["query"];

function DemoToday({ state, base }: DemoViewProps) {
  const data = derive(state);
  const { monthly, currentLevel } = data;
  const next = recommendedMission(data);
  const route = next ? "?view=mission-details&mission=" + next.id : "?view=missions";
  return <TodayDashboard base={base} name={demoProfile(state).name} greeting="Welcome back" applicationsLabel="My assignments"
    date={new Intl.DateTimeFormat("en-IN", { dateStyle:"full", timeZone:"Asia/Kolkata" }).format(new Date(state.clock))}
    levels={data.levels.map(level => ({ name:level.title, state:level.status, href:base+"?"+new URLSearchParams({view:"level-details",level:level.id}) }))}
    intro={"Level " + currentLevel + " · " + (opportunities.find(o => o.levelId === "level-" + currentLevel)?.title ?? "Participant orientation")}
    target={monthly.target} earned={BigInt(monthly.earned) * 100n} remaining={BigInt(Math.max(0, monthly.target - monthly.earned)) * 100n}
    percentage={Math.min(100, Math.floor(monthly.earned * 100 / monthly.target))} admissionLabel={monthly.verifiedAdmissions + " verified admission" + (monthly.verifiedAdmissions === 1 ? "" : "s") + " this month"}
    progress={next?.progress} active={state.assignments.length} pipeline={state.enquiries.length + " enquiries · " + state.applications.length + " applications"}
    title={next?.title ?? "All available missions are up to date"} description={next?.description ?? "Review your completed work and pending verification."}
    button={next?.status === "In Progress" ? "Continue mission" : next ? "Start today’s mission" : "View missions"} missionHref={base + route}/>;
}

function DemoProfile(props: DemoViewProps) {
  const identity = demoProfile(props.state);
  const editHref = props.base + "?view=worker-profile&section=edit#profile-preference";
  const portalBase = props.base.startsWith("/sites/") ? "/sites/jobs" : "";
  const groups = [
    { title: "Preferences", items: [
      { label: "Introduction language", href: editHref, Icon: Languages, value: identity.language.toUpperCase() },
      { label: "Notifications", href: props.base + "?view=notifications", Icon: Bell },
    ] },
    { title: "Workspace & support", items: [
      { label: "My assignments", href: props.base + "?view=my-applications", Icon: FileCheck2 },
      { label: "Support requests", href: props.base + "?view=worker-help&topic=request", Icon: CircleHelp },
    ] },
  ];

  return <AccountOverview
    name={identity.name} email={participant.email} timezone={identity.timezone} participantId={participant.id}
    status={props.state.assignments.length ? "Active assignment" : "Participant account"}
    editHref={editHref} groups={groups} termsHref={portalBase + "/terms"} privacyHref={portalBase + "/privacy"}
    editor={props.query.section === "edit" ? <DemoProfileEditor {...props} /> : undefined}
  >
    <ProfileSetting id="about-you-profile-title" title="About you" icon={<UserRound size={20} />}>
      <dl className={`${profile.facts} sm:grid-cols-2!`}>
        <div><dt>Current situation</dt><dd>{participant.situation}</dd></div>
        <div><dt>Education</dt><dd>{participant.education}</dd></div>
        <div><dt>Location</dt><dd>{participant.location}</dd></div>
        <div><dt>Availability</dt><dd>{participant.availability}</dd></div>
      </dl>
    </ProfileSetting>
    <DemoPlan {...props} />
  </AccountOverview>;
}

function content(props: DemoViewProps) {
  switch (props.view) {
    case "home": case "overview": return <DemoToday {...props}/>;
    case "admission-tracker": return <DemoAdmissions {...props}/>;
    case "monthly-review": case "earnings-overview": return <DemoEarnings {...props}/>;
    case "worker-profile": return <DemoProfile {...props}/>;
    case "vision": return <DemoPlan {...props}/>;
    case "worker-help": return <OverviewSupport base={props.base} query={props.query} worker={false} requests={<DemoSupportRequests {...props}/>}/>;
    case "search": return <DemoSearch {...props}/>;
    case "notifications": return <DemoNotices {...props}/>;
    case "opportunities": return <DemoOpportunities {...props}/>;
    case "share-resources": return <DemoShareResources {...props}/>;
    case "progress-30": return <DemoCalendar {...props}/>;
    case "my-applications": return <DemoAssignments {...props}/>;
    case "journey-map": case "level-details": case "missions": case "mission-details":
    case "training-resources": case "practice-room": case "opportunity-agreement": case "opportunity-details": return <DemoJourney {...props}/>;
    default: return <section className={ui.card}><h2>This view is outside Rahul’s demo</h2><Link href={props.base + "?view=journey-map"}>Return to My Journey</Link></section>;
  }
}

export async function LocalDemoGateway({ query, base, homeHref }: { query: Query; base: string; homeHref: string }) {
  const jar = await cookies();
  const token = jar.get(demoCookie)?.value;
  const session = readDemoSession(token);
  if (!session) return <LaunchDemo/>;
  const { state, revision } = session;
  const view = typeof query.view === "string" ? query.view : "home";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string" && key !== "demoNotice" && key !== "demo") params.set(key, value);
  }
  let notice: { ok: boolean; message: string } | undefined;
  try {
    const message = JSON.parse(jar.get("nicejobs_demo_notice")?.value ?? "null");
    if (message && message.nonce === query.demoNotice && typeof message.message === "string") notice = message;
  } catch { /* Ignore an expired or malformed notice. */ }
  const unread = state.admissions.filter(a => !state.experience?.readNotices?.includes(a.id)).reverse();
  return <DashboardShell base={base} homeHref={homeHref} language="en" name={demoProfile(state).name} email={participant.email} view={view} exitDemo={exitDemoAction}
    notifications={{ status: "AVAILABLE", count: unread.length, items: unread.slice(0,3).map(a => ({id:a.id,title:"Admission update",message:a.learner+" · "+(a.reversal ? "reversed" : a.status),date:(a.reversal?.at ?? a.verifiedAt ?? a.submittedAt).slice(0,10),href:trackerHref(base,{admissionId:a.id})})) }}>
    <ScenarioControls workspace={token ? demoWorkspaceLabel(token) : undefined} scenario={state.scenarioId} revision={revision} returnTo={base + "?" + params}/>
    {notice && <Feedback tone={notice.ok ? "success" : "warning"} className="mb-4">{notice.message}</Feedback>}
    {content({ state, revision, view, base, query })}
  </DashboardShell>;
}
