import { canApplyToRole, levelRequirementLabel } from "@client/lib/job-level-requirement";
import { employeeService } from "@server/services/nicejobs/employee";
import { formatUserTime } from "@client/lib/timezone";
import { nextPlanningStep } from "@server/services/nicejobs/journey-profile";
import { readParticipantJourney } from "@server/services/nicejobs/participant-journey-read";
import { ArrowLeft, ArrowRight, Flag } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import { Feedback } from "@client/components/ui/feedback";
import { Progress } from "@client/components/ui/primitives";
import { JourneyMapView } from "@client/app/app/nicejobs/journey-map-view";
import { LevelSummary } from "./level-summary";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import { JourneyHeading } from "./journey-heading";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { currentEarningsMonth, formatOverviewMoney, readMonthlyEarnings } from "@server/services/nicejobs/overview-progress";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import type { OverviewPageProps } from "./overview-types";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import d from "@client/app/app/nicejobs/demo-level.module.css";

const states = { Completed: "completed", Active: "active", Available: "available", Locked: "locked", "Coming soon": "locked" } as const;
const link = (base: string, view: string, data: Record<string, string> = {}) => base + "?" + new URLSearchParams({ view, ...data });
const levelParams = (level: ParticipantLevel): Record<string, string> => level.assignment ? { level: level.id, assignmentId: level.assignment.id } : { level: level.id };
const levelLink = (base: string, level: ParticipantLevel) => link(base, "level-details", levelParams(level));

function Unlock({ level }: { level: ParticipantLevel }) {
  const rule = (level.job ?? level.application)?.disclosure?.journey?.prerequisite;
  if (!rule && level.job?.roles?.length) return <ul className={d.instructions}>{level.job.roles.map(role =>
    <li key={role.id}>{role.title} · {levelRequirementLabel(role.minimumCompletedLevels)}{role.remaining === 0 && " · Full"}</li>)}</ul>;
  if (!rule) return <p>{level.job?.disclosure?.eligibility ?? "Entry requirements will appear with the published opportunity."}</p>;
  return <><p>Complete the following requirements for {rule.sourceCode}.</p><ul className={d.instructions}>
    {rule.requireReadiness && <li>Practical jobs or approved readiness · {level.access ? level.access.ready ? "Completed" : "Pending" : "Progress unavailable"}</li>}
    {rule.verifiedAdmissions > 0 && <li>Verified eligible admissions · {level.access ? level.access.verified + " of " + rule.verifiedAdmissions : "Progress unavailable"}</li>}
  </ul></>;
}

function continueUrl(base: string, level: ParticipantLevel, setupPath?:string) {
  if (level.id === "level-1" && !level.code) return setupPath ?? link(base, "vision");
  if (level.assignment) return levelLink(base, level) + "#level-small-jobs";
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
  const assignmentId = typeof props.query.assignmentId === "string" ? props.query.assignmentId : undefined;
  const [journey,finance] = await Promise.all([
    readParticipantJourney(userId,account.journey,!!account.target,context.navigation.data?.training.own, true, assignmentId),
    context.navigation.data?.canReadOwnWallet ? dashboardRead(() => readMonthlyEarnings(userId, currentEarningsMonth(account.planTimezone))) : null,
  ]);
  const {levels,active,error} = journey, target = !!account.target;
  const selected = assignmentId
    ? levels.find(level => level.assignment?.id === assignmentId)
    : levels.find(level => level.id === props.query.level);
  const next = levels.find(level => level.status === "Locked" && !!level.code);
  const map = props.view === "journey-map";
  const summary = <aside className={s.stack}><section className={s.panel}><h2>Monthly plan</h2><dl className={d.metrics}>
    <div><dt>Target</dt><dd>{account.target ? formatOverviewMoney(BigInt(account.target) * 100n) : "Choose a target"}</dd></div>
    <div><dt>Verified earnings</dt><dd>{finance?.data?.earnedMinor != null ? formatOverviewMoney(finance.data.earnedMinor) : "Unavailable"}</dd></div>
    <div><dt>Verified admissions this month</dt><dd>{finance?.data?.admissions ?? "Unavailable"}</dd></div></dl>
    <Link href={link(base, "earnings-overview")}>View earnings</Link></section>
    {next && <section className={s.panel}><h2>Next unlock</h2><strong>{next.name}</strong><Unlock level={next}/>
      {selected?.id !== next.id && <Link href={levelLink(base, next)}>View requirements</Link>}</section>}
  </aside>;
  if (map) return <section className={s.page}><JourneyHeading base={base} levelNumber={levels.indexOf(active) + 1} name={active.name} status={active.status}
    actionHref={active.status === "Completed" ? levelLink(base, active) : continueUrl(base, active, setupPath)}
    actionLabel={active.status === "Completed" ? "Review " + active.name : active.assignment ? "Open training jobs" : "Continue journey"}/>
    {error && <Feedback>Some journey records are unavailable. <Anchor className={s.inlineAction} href={link(base, "journey-map", assignmentId ? { assignmentId } : {})}>Try again</Anchor></Feedback>}
    <div className={s.split}><JourneyMapView current={levels.indexOf(active)} milestones={levels.map(level => ({
      name: level.name, role: level.role, state: level.status, progress: level.progress, visualState: states[level.status], link: levelLink(base, level),
      action: level.status === "Locked" ? "View requirements" : level.status === "Coming soon" ? "Preview chapter" : "Open level"
    }))}/>{summary}</div></section>;
  if (!selected) return <section className={s.page + " " + u.page}><h1>Level details</h1>
    {error && <Feedback tone="warning">Level records could not be loaded. <Anchor href={link(base, "level-details",
      Object.fromEntries(Object.entries(props.query).filter((entry): entry is [string, string] => typeof entry[1] === "string")))}>Retry level</Anchor></Feedback>}
    {assignmentId && journey.assignments.some(row => row.id === assignmentId) && <Link href={link(base,"my-work",{workspaceId:assignmentId,workView:"level"})}>Open your assigned training jobs</Link>}
    <Link href={link(base, "journey-map")}>Choose a level from My Journey</Link></section>;
  const level = selected;
  const nextChapter = level.status === "Completed"
    ? levels.slice(levels.indexOf(level) + 1).find(chapter => chapter.status === "Available" || chapter.status === "Active")
    : undefined;
  const back = <Link className={s.back} href={link(base, "journey-map")}><ArrowLeft size={16}/> My Journey</Link>;
  const number = levels.indexOf(level) + 1;
  const openings = level.openings?.length ? <section className={s.panel}><h2>Jobs at this milestone</h2>
    <p>{levelRequirementLabel(number)}</p>
    <ul className={d.rows}>{level.openings.map(({ versionId, company, role }) => {
      const eligible = canApplyToRole(role);
      const href = eligible ? link(base, "apply", { versionId, postingRoleId: role.id }) : link(base, "opportunity-details", { versionId });
      return <li key={versionId + role.id}><Link href={href}><span><strong>{role.title}</strong><small>{company}</small></span>
        <span>{eligible ? "Apply" : "View requirements"}</span><ArrowRight size={15} aria-hidden="true"/></Link></li>;
    })}</ul></section> : null;
  if (level.status === "Coming soon") return <section className={s.page + " " + u.page}>{back}
    <LevelSummary number={number} title={level.name} status={level.status} description={level.description}/>{openings}</section>;
  const detail = level.training && level.status !== "Locked" ? await dashboardRead(() => onboardingService.detail(userId, level.training!.reference, true, typeof props.query.after === "string" ? props.query.after : undefined)) : null;
  const jobsAfter = typeof props.query.jobsAfter === "string" ? props.query.jobsAfter : undefined;
  const assignment = level.assignment;
  const jobs = assignment ? await dashboardRead(() => employeeService.work(userId, {
    workspaceId: assignment.id, view: "level", limit: 15, after: jobsAfter,
  })) : null;
  let action: { href: string; label: string } | undefined;
  if (level.status === "Completed") {
    action = nextChapter ? { href: levelLink(base, nextChapter), label: "Continue to " + nextChapter.name }
      : { href: link(base, "journey-map"), label: "Return to journey map" };
  } else if (level.status !== "Locked") {
    if (assignment) action = { href: "#level-small-jobs", label: "View training jobs" };
    else if (level.id === "level-1" && !level.code && setupPath) action = { href: setupPath, label: "Continue setup" };
    else if (level.training || level.application || level.job) {
      action = { href: continueUrl(base, level, setupPath), label: level.training ? "Open current mission" : level.application ? "Review application" : "Review opportunity" };
    }
  }
  return <section className={s.page + " " + u.page}>{back}
    <LevelSummary number={number} title={level.name} status={level.status} description={[level.role, level.description].filter(Boolean).join(" · ")} progress={assignment ? undefined : level.progress}>
      {action && <LinkButton className={s.primary} href={action.href}>{action.label}</LinkButton>}{level.status === "Completed" && level.training && <Link href={link(base, "my-onboarding", { reference: level.training.reference })}>Review training</Link>}
    </LevelSummary>
    {error && <Feedback>Some progress records are temporarily unavailable.</Feedback>}
    <div className={s.split}><div className={s.stack}>
      {openings}
      {assignment && <section className={s.panel} id="level-small-jobs" aria-labelledby="small-jobs-heading">
        <h2 className={s.withIcon} id="small-jobs-heading"><Flag size={17} aria-hidden="true"/>Practical training</h2>
        <p>Complete the small jobs assigned to you for this level.</p>
        {jobs?.data ? <>
          {assignment.total > 0 && <Progress label={assignment.completed + " of " + assignment.total + " jobs completed"}
            value={100 * assignment.completed / assignment.total} size="sm"/>}
          {jobs.data.records.length ? <ol className={d.rows}>{jobs.data.records.map(job =>
            <li key={job.id}><Link href={link(base, "mission-details", { task: job.id, ...levelParams(level), ...(jobsAfter ? { jobsAfter } : {}) })}>
              <span><strong>{job.title}</strong><small>{job.dueDate ? "Due " + formatUserTime(job.dueDate, jobs.data!.timezone) : "No deadline"}{job.evidenceRequired && " · Evidence required"}</small></span>
              <span className={d.status} data-status={job.status === "COMPLETED" ? "Completed" : undefined}>
                {job.status === "TODO" ? "To do" : job.status === "IN_PROGRESS" ? "In progress" : job.status[0] + job.status.slice(1).toLowerCase()}</span>
              <ArrowRight size={15} aria-hidden="true"/></Link></li>)}</ol>
            : <p>{jobsAfter ? "No more jobs on this page." : "Your manager’s small jobs for this level will appear here."}</p>}
          <nav className={s.tabs} aria-label="Small job pages">
            {jobsAfter && <Link href={levelLink(base, level) + "#level-small-jobs"}>First jobs</Link>}
            {jobs.data.nextCursor && <Link href={link(base, "level-details", { ...levelParams(level), jobsAfter: jobs.data.nextCursor }) + "#level-small-jobs"}>More small jobs</Link>}
          </nav>
        </> : <Feedback>Your assigned jobs could not be opened. <Anchor href={link(base, "level-details", { ...levelParams(level), ...(jobsAfter ? { jobsAfter } : {}) }) + "#level-small-jobs"}>Reload level</Anchor></Feedback>}
      </section>}
      {(!assignment || detail?.data || detail?.status === "UNAVAILABLE") && <section className={s.panel}><h2><Flag size={17}/> {level.status === "Locked" ? "Unlock requirements" : assignment ? "Supporting lessons" : "Level missions"}</h2>
      {(level.id === "level-1" && !level.code) ? <ul className={d.rows}>{[["Create your account",true,link(base,"worker-profile")],["Complete your participant profile",profile,setupBase+"about-you"],
        ["Explore the opportunity ecosystem",!!account.journey.ecosystemComplete,setupBase+"next"],
        ["Set your monthly goal and daily time",target && !!account.journey.preferences,setupBase+"next-stage"],
        ["Review your personal earning plan",!!(account.journey.initialPlanComplete || account.journey.plan),setupBase+"target-complete"]].map(([label,done,path]) =>
        <li key={String(label)}><Link href={String(path)}><strong>{label}</strong><small>{done ? "Completed" : "Available"} · Required</small></Link></li>)}</ul> :
        level.status === "Locked" ? <Unlock level={level}/> : <>
        {detail?.data && <><ul className={d.rows}>{detail.data.progress.map(activity => <li key={activity.id}>
          <Link href={link(base,"mission-details",{ reference:detail.data!.reference,activity:activity.id })}><span><strong>{activity.title}</strong><small>{activity.required ? "Required" : "Optional"} · {activity.phase.toLowerCase()}</small></span>
            <span>{activity.complete ? "Completed" : activity.actionable ? "Available" : activity.lockReason || activity.status.replaceAll("_"," ")}</span></Link></li>)}</ul>
          {detail.data.nextCursor && <Link href={link(base,"level-details",{...levelParams(level),after:detail.data.nextCursor})}>More missions</Link>}</>}
        {detail?.status === "UNAVAILABLE" && <Feedback>Assigned learning could not be loaded. <Anchor href={link(base, "level-details", { ...levelParams(level), ...(typeof props.query.after === "string" ? { after: props.query.after } : {}) })}>Reload level</Anchor></Feedback>}
        {!detail?.data && detail?.status !== "UNAVAILABLE" && !assignment && <p>{level.application ? "Open your application to review the current assignment and its next step." : "Review the published opportunity and its requirements before applying."}</p>}
        </>}
      </section>}
      </div>{summary}</div></section>;
}
