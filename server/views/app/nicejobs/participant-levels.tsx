import { nextPlanningStep } from "@server/services/nicejobs/journey-profile";
import { readParticipantJourney } from "@server/services/nicejobs/participant-journey-read";
import { ArrowLeft, ArrowRight, Flag, LockKeyhole } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import { Feedback } from "@client/components/ui/feedback";
import { Progress } from "@client/components/ui/primitives";
import { JourneyMapView } from "@client/app/app/nicejobs/journey-map-view";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { currentEarningsMonth, formatOverviewMoney, readMonthlyEarnings } from "@server/services/nicejobs/overview-progress";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import type { OverviewPageProps } from "./overview-types";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import d from "@client/app/app/nicejobs/demo-level.module.css";

const states = { Completed: "completed", Active: "active", Available: "available", Locked: "locked", "Coming soon": "locked" } as const;
const link = (base: string, view: string, data: Record<string, string> = {}) => base + "?" + new URLSearchParams({ view, ...data });
const levelLink = (base: string, level: ParticipantLevel) => link(base, "level-details", { level: level.id });

function Unlock({ level }: { level: ParticipantLevel }) {
  const rule = (level.job ?? level.application)?.disclosure?.journey?.prerequisite;
  if (!rule) return <p>{level.job?.disclosure?.eligibility ?? "Entry requirements will appear with the published opportunity."}</p>;
  return <><p>Complete the following requirements in AIRA Startup Skool.</p><ul className={d.instructions}>
    {rule.requireReadiness && <li>Approved readiness · {level.access ? level.access.ready ? "Completed" : "Awaiting approval" : "Progress unavailable"}</li>}
    {rule.verifiedAdmissions > 0 && <li>Verified eligible admissions · {level.access ? level.access.verified + " of " + rule.verifiedAdmissions : "Progress unavailable"}</li>}
  </ul></>;
}

function continueUrl(base: string, level: ParticipantLevel, setupPath?:string) {
  if (level.id === "level-1") return setupPath ?? link(base, "vision");
  if (level.training) return link(base, "mission-details", { reference: level.training.reference });
  if (level.application) return link(base, "my-applications", { reference: level.application.reference });
  return level.job && level.status === "Available" ? link(base, "opportunity-details", { versionId: level.job.id }) : levelLink(base, level);
}

export async function ParticipantLevels(props: OverviewPageProps) {
  const { base, userId, context } = props;
  const account = context.account;
  const profile = !!account.journey.applicant;
  const setupBase = (base.startsWith("/sites/jobs") ? "/sites/jobs" : "") + "/signup/";
  const nextStep = nextPlanningStep(account.journey,account.target);
  const setupPath = nextStep ? setupBase + nextStep.path : undefined;
  const [journey,finance] = await Promise.all([
    readParticipantJourney(userId,account.journey,!!account.target,context.navigation.data?.training.own),
    context.navigation.data?.canReadOwnWallet ? dashboardRead(() => readMonthlyEarnings(userId, currentEarningsMonth(account.planTimezone))) : null,
  ]);
  const {levels,active,error} = journey, target = !!account.target;
  const selected = levels.find(level => level.id === props.query.level);
  const next = levels.find(level => level.status === "Locked" && !!level.code);
  const map = props.view === "journey-map";
  const summary = <aside className={s.stack}><section className={s.panel}><h2>Monthly plan</h2><dl className={d.metrics}>
    <div><dt>Target</dt><dd>{account.target ? formatOverviewMoney(BigInt(account.target) * 100n) : "Choose a target"}</dd></div>
    <div><dt>Verified earnings</dt><dd>{finance?.data?.earnedMinor != null ? formatOverviewMoney(finance.data.earnedMinor) : "Unavailable"}</dd></div>
    <div><dt>Verified admissions this month</dt><dd>{finance?.data?.admissions ?? "Unavailable"}</dd></div></dl>
    <Link href={link(base, "earnings-overview")}>View earnings</Link></section>
    {next && <section className={s.panel}><h2>Next unlock</h2><strong>{next.name}</strong><Unlock level={next}/>
      {selected?.id !== next.id && <Link href={levelLink(base, next)}>View requirements</Link>}</section>}
    <Link href={link(base, "mentor")}>Ask your mentor <ArrowRight size={14}/></Link>
  </aside>;
  if (map) return <section className={s.page}><header className={s.heading}><h1>My Opportunity Journey</h1><p>Open a flag to see its missions, progress and entry requirements.</p></header>
    {error && <Feedback>Some journey records are unavailable. <Link href={link(base, "journey-map")}>Try again</Link></Feedback>}
    <div className={s.split}><JourneyMapView current={levels.indexOf(active)} milestones={levels.map(level => ({
      name: level.name, role: level.role, state: level.status, progress: level.progress, visualState: states[level.status], link: levelLink(base, level), openOnSelect: true,
      action: level.status === "Locked" ? "View requirements" : level.status === "Coming soon" ? "Preview chapter" : "Open level"
    }))}/>{summary}</div><nav className={s.tabs}>
      {active.status === "Completed"
        ? <LinkButton color="primary" href={levelLink(base, active)}>Review {active.name}</LinkButton>
        : <LinkButton color="primary" href={continueUrl(base, active, setupPath)}>Continue journey</LinkButton>}
      <Link href={link(base, "missions")}>My missions</Link><Link href={link(base, "home")}>Back to Today</Link></nav></section>;
  if (!selected) return <Feedback>Choose a level from <Link href={link(base, "journey-map")}>My Journey</Link>.</Feedback>;
  const level = selected;
  const nextChapter = level.status === "Completed"
    ? levels.slice(levels.indexOf(level) + 1).find(chapter => chapter.status === "Available" || chapter.status === "Active")
    : undefined;
  const back = <Link className={s.back} href={link(base, "journey-map")}><ArrowLeft size={16}/> My Journey</Link>;
  if (level.status === "Coming soon") return <section className={s.page}>{back}<div className={s.panel}><LockKeyhole size={26}/><span className={s.caption}>Level {levels.indexOf(level)+1} · Coming soon</span><h1>{level.name}</h1><p>{level.description}</p></div></section>;
  const detail = level.training && level.status !== "Locked" ? await dashboardRead(() => onboardingService.detail(userId, level.training!.reference, true, typeof props.query.after === "string" ? props.query.after : undefined)) : null;
  return <section className={s.page}>{back}<header className={s.heading}><span className={s.caption}>Level {levels.indexOf(level)+1} · {level.status}</span><h1>{level.name}</h1><p>{level.role} · {level.description}</p></header>
    {error && <Feedback>Some progress records are temporarily unavailable.</Feedback>}
    <div className={s.split}><section className={s.panel}><h2><Flag size={17}/> {level.status === "Locked" ? "Unlock requirements" : "Level missions"}</h2>
      {level.progress !== undefined && <Progress value={level.progress} showValueLabel aria-label="Required level progress"/>}
      {level.id === "level-1" ? <ul className={d.rows}>{[["Create your account",true,link(base,"worker-profile")],["Complete your participant profile",profile,setupBase+"about-you"],
        ["Explore the opportunity ecosystem",!!account.journey.ecosystemComplete,setupBase+"next"],
        ["Set your monthly goal and daily time",target && !!account.journey.preferences,setupBase+"next-stage"],
        ["Review your personal earning plan",!!(account.journey.initialPlanComplete || account.journey.plan),setupBase+"target-complete"]].map(([label,done,path]) =>
        <li key={String(label)}><Link href={String(path)}><strong>{label}</strong><small>{done ? "Completed" : "Available"} · Required</small></Link></li>)}</ul> :
        level.status === "Locked" ? <Unlock level={level}/> : <>
        {detail?.data && <><ul className={d.rows}>{detail.data.progress.map(activity => <li key={activity.id}>
          <Link href={link(base,"mission-details",{ reference:detail.data!.reference,activity:activity.id })}><span><strong>{activity.title}</strong><small>{activity.required ? "Required" : "Optional"} · {activity.phase.toLowerCase()}</small></span>
            <span>{activity.complete ? "Completed" : activity.actionable ? "Available" : activity.lockReason || activity.status.replaceAll("_"," ")}</span></Link></li>)}</ul>
          {detail.data.nextCursor && <Link href={link(base,"level-details",{level:level.id,after:detail.data.nextCursor})}>More missions</Link>}</>}
        {detail?.status === "UNAVAILABLE" && <Feedback>Assigned learning could not be loaded. <Link href={levelLink(base,level)}>Reload level</Link></Feedback>}
        {!detail?.data && <p>{level.application ? "Open your application to review the current assignment and its next step." : "Review the published opportunity and its requirements before applying."}</p>}
        {level.status !== "Completed" && <LinkButton href={continueUrl(base,level,setupPath)}>{level.training ? "Open current mission" : level.application ? "Review application" : "Review opportunity"}</LinkButton>}</>}
      {level.status === "Completed" && <nav className={s.tabs} aria-label="After completing this level">
        {nextChapter
          ? <LinkButton color="primary" href={levelLink(base, nextChapter)}>Continue to {nextChapter.name}</LinkButton>
          : <LinkButton color="primary" href={link(base, "journey-map")}>Return to journey map</LinkButton>}
        {level.training && <Link href={link(base, "my-onboarding", { reference: level.training.reference })}>Review training</Link>}
      </nav>}
      </section>{summary}</div></section>;
}
