import { isJobLevelTool, participantJobView } from "@client/lib/nicejobs-dashboard";
import { demoWorkspaceLabel } from "@server/services/demo/workspace-label";
import { trackerHref } from "./demo-admissions";
import { DemoCalendar, DemoNotices, DemoProfileEditor, DemoSupportRequests } from "./demo-participant-activity";
import { demoProfile } from "@demo/participant-activity";
import { DemoSearch, DemoShareResources } from "./demo-opportunity-hub";
import { cookies } from "@server/http/context";
import { LaunchDemo, ScenarioControls } from "@admin/scenario-controls";
import { DashboardShell } from "@client/app/app/nicejobs/dashboard-shell";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { Languages, Pencil, Target, UserRound } from "lucide-react";
import { demoCookie } from "@server/services/demo/access";
import { readDemoSession } from "@server/services/demo/storage";
import { exitDemoAction } from "@server/view-actions/ssr-function";
import { participant, opportunities, missions } from "@demo/catalog";
import { OverviewSupport } from "./overview-support";
import { DemoJourney } from "./demo-journey";
import { DemoAdmissions, DemoEarnings, DemoPlan, type DemoViewProps } from "./demo-finance";
import { AccountOverview, type ProfileGroup } from "./account-overview";
import { ProfileSetting } from "./participant-profile";
import ui from "@client/app/app/nicejobs/overview.module.css";
import profile from "@client/app/app/nicejobs/participant-profile.module.css";

type Query = DemoViewProps["query"];

function DemoProfile(props: DemoViewProps) {
  const identity = demoProfile(props.state);
  const portalBase = props.base.startsWith("/sites/") ? "/sites/jobs" : "";
  const groups: ProfileGroup[] = [
    { title: "My profile", items: [
      { section: "about", label: "About you", Icon: UserRound,
        panel: <ProfileSetting id="about-you-profile-title" title="About you" icon={<UserRound size={20}/>}>
          <dl className={profile.facts}>
            <div><dt>Education</dt><dd>{participant.education}</dd></div>
            <div><dt>Location</dt><dd>{participant.location}</dd></div>
            <div><dt>Availability</dt><dd>{participant.availability}</dd></div>
          </dl>
        </ProfileSetting> },
      { section: "edit", label: "Personal details", Icon: Pencil, panel: <DemoProfileEditor {...props}/> },
      { section: "target", label: "Monthly earning target", Icon: Target, panel: <DemoPlan {...props}/> },
    ] },
    { title: "Account settings", items: [
      { section: "language", label: "Introduction language", Icon: Languages, value: identity.language.toUpperCase(),
        panel: <DemoProfileEditor {...props} languageOnly/> },
    ] },
  ];
  return <AccountOverview base={props.base} selection={props.query.section} name={identity.name}
    email={participant.email} timezone={identity.timezone} participantId={participant.id}
    status="Participant account"
    groups={groups} termsHref={portalBase + "/terms"} privacyHref={portalBase + "/privacy"}/>;
}

function content(props: DemoViewProps) {
  switch (props.view) {
    case "level-leads": case "admission-tracker": return <DemoAdmissions {...props}/>;
    case "monthly-review": case "earnings-overview": return <DemoEarnings {...props}/>;
    case "worker-profile": return <DemoProfile {...props}/>;
    case "vision": return <DemoPlan {...props}/>;
    case "worker-help": return <OverviewSupport base={props.base} query={props.query} worker={false} requests={<DemoSupportRequests {...props}/>}/>;
    case "search": return <DemoSearch {...props}/>;
    case "notifications": return <DemoNotices {...props}/>;
    case "share-resources": return <DemoShareResources {...props}/>;
    case "progress-30": return <DemoCalendar {...props}/>;
    case "journey-map": case "level-details": case "job-details": case "lessons": case "live-sessions": return <DemoJourney {...props}/>;
    default: return <section className={ui.card}><h2>This view is outside Rahul’s demo</h2><Link href={props.base + "?view=journey-map"}>Return to My Journey</Link></section>;
  }
}

export async function LocalDemoGateway({ query, base, homeHref }: { query: Query; base: string; homeHref: string }) {
  const jar = await cookies();
  const token = jar.get(demoCookie)?.value;
  const session = readDemoSession(token);
  if (!session) return <LaunchDemo/>;
  const { state, revision } = session;
  const requested = typeof query.view === "string" ? query.view : "home";
  const source = !query.job && !query.level && query.mission ? missions.find(item => item.id === query.mission) : undefined;
  const job = opportunities.find(item => query.job ? item.code === query.job : item.levelId === (query.level ?? source?.levelId));
  const mapped = participantJobView(requested, query);
  const requestedTool = isJobLevelTool(requested) ? requested : query.tool;
  const tool = job && mapped === "level-details" && isJobLevelTool(requestedTool) ? requestedTool : undefined;
  const view = tool ?? (mapped === "level-details" && !job && !query.level && !query.mission && !query.resource && !query.scenario && !query.task ? "journey-map" : mapped);
  const selectedQuery = job ? { ...query, job:job.code, level:job.levelId, opportunity:job.id, tool } : query;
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
  return <DashboardShell levelWorkspace base={base} homeHref={homeHref} language="en" name={demoProfile(state).name} email={participant.email} view={view} exitDemo={exitDemoAction}
    notifications={{ status: "AVAILABLE", count: unread.length, items: unread.slice(0,3).map(a => ({id:a.id,title:"Admission update",message:a.learner+" · "+(a.reversal ? "reversed" : a.status),date:(a.reversal?.at ?? a.verifiedAt ?? a.submittedAt).slice(0,10),href:trackerHref(base,{admissionId:a.id})})) }}>
    <ScenarioControls workspace={token ? demoWorkspaceLabel(token) : undefined} scenario={state.scenarioId} revision={revision} returnTo={base + "?" + params}/>
    {notice && <Feedback tone={notice.ok ? "success" : "warning"} className="mb-4">{notice.message}</Feedback>}
    {tool && tool !== "job-details" && job && <Link href={base + "?" + new URLSearchParams({view:"level-details",job:job.code})}>← {job.role}</Link>}
    {content({ state, revision, view, base, query:selectedQuery })}
  </DashboardShell>;
}
