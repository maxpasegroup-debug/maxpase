import { levelRequirementLabel } from "@client/lib/job-level-requirement";
import { employeeService } from "@server/services/nicejobs/employee";
import { applicationService } from "@server/services/nicejobs/applications";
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

type RequirementAction = { href: string; label: string };

function RequirementRow({ title, progress, action }: { title: string; progress: string; action: RequirementAction }) {
  return <li><Link href={action.href}>
    <span><strong>{title}</strong><small>{progress} · {action.label}</small></span>
    <ArrowRight size={16} aria-hidden="true"/>
  </Link></li>;
}

function entryAction(base: string, source: ParticipantLevel | undefined): RequirementAction {
  if (source?.training) return { href: link(base, "my-onboarding", { reference: source.training.reference }), label: "Open training and readiness" };
  if (source?.application) return { href: link(base, "my-applications", { reference: source.application.reference }), label: "View your application’s next step" };
  if (source?.job) return { href: link(base, "opportunity-details", { versionId: source.job.id }), label: "View prerequisite opportunity" };
  return { href: link(base, "opportunities"), label: "Browse opportunities" };
}

function Unlock({ base, level, journey }: { base: string; level: ParticipantLevel; journey: Awaited<ReturnType<typeof readParticipantJourney>> }) {
  const rule = (level.job ?? level.application)?.disclosure?.journey?.prerequisite;
  if (!rule && level.job?.roles?.length) return <ul className={d.instructions}>{level.job.roles.map(role =>
    <li key={role.id}>{role.title} · {levelRequirementLabel(role.minimumCompletedLevels)}{role.remaining === 0 && " · Full"}</li>)}</ul>;
  if (!rule) return <p>{level.job?.disclosure?.eligibility ?? "Entry requirements will appear with the published opportunity."}</p>;
  const source = journey.levels.find(chapter => chapter.code === rule.sourceCode);
  const assignment = source?.assignment ?? journey.assignments.find(row => row.templateCode === rule.sourceCode);
  const entry = entryAction(base, source);
  const readiness = assignment && (assignment.total > 0 || !source?.training)
    ? { href: source?.assignment ? levelLink(base, source) + "#level-small-jobs" : link(base, "my-work", { workspaceId: assignment.id, workView: "level" }), label: "Open practical jobs" }
    : entry;
  const admissions = assignment
    ? { href: link(base, "admission-tracker", { opportunity: assignment.id }), label: "Open admission tracker" }
    : entry;
  return <><p>Complete the following requirements for {source?.name ?? rule.sourceCode}.</p><ul className={u.rows}>
    {rule.requireReadiness && <RequirementRow title="Practical jobs or approved readiness"
      progress={level.access ? level.access.ready ? "Completed" : "Pending" : "Progress unavailable"} action={readiness}/>}
    {rule.verifiedAdmissions > 0 && <RequirementRow title="Verified eligible admissions"
      progress={level.access ? level.access.verified + " of " + rule.verifiedAdmissions : "Progress unavailable"} action={admissions}/>}
  </ul>{rule.verifiedAdmissions > 0 && !assignment && <p>Admission tracking opens when your assignment for this opportunity is active.</p>}</>;
}

function continueUrl(base: string, level: ParticipantLevel, setupPath?:string) {
  if (level.id === "level-1" && !level.code) return setupPath ?? link(base, "vision");
  if (level.assignment) return levelLink(base, level) + "#level-small-jobs";
  if (level.training) return link(base, "mission-details", { reference: level.training.reference });
  if (level.application) return link(base, "my-applications", { reference: level.application.reference });
  if (level.job && level.postingRoleId && level.status === "Available")
    return link(base, "apply", { versionId: level.job.id, postingRoleId: level.postingRoleId });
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
    {next && <section className={s.panel}><h2>Next unlock</h2><strong>{next.name}</strong><Unlock base={base} level={next} journey={journey}/>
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
  if (level.status === "Coming soon") return <section className={s.page + " " + u.page}>{back}
    <LevelSummary number={number} title={level.name} status={level.status} description={level.description}/></section>;
  const detail = level.training && level.status !== "Locked" ? await dashboardRead(() => onboardingService.detail(userId, level.training!.reference, true, typeof props.query.after === "string" ? props.query.after : undefined)) : null;
  const jobsAfter = typeof props.query.jobsAfter === "string" ? props.query.jobsAfter : undefined;
  const assignment = level.assignment;
  const accepted = level.application?.status === "OFFER_ACCEPTED" ? level.application.reference : undefined;
  const [jobs, materials] = await Promise.all([
    assignment ? dashboardRead(() => employeeService.work(userId, { workspaceId: assignment.id, view: "level", limit: 15, after: jobsAfter })) : null,
    accepted ? dashboardRead(() => applicationService.jobResources(userId, accepted)) : null,
  ]);
  let action: { href: string; label: string } | undefined;
  if (level.status === "Completed") {
    action = nextChapter ? { href: levelLink(base, nextChapter), label: "Continue to " + nextChapter.name }
      : { href: link(base, "journey-map"), label: "Return to journey map" };
  } else if (level.status !== "Locked" || level.application) {
    if (assignment) action = { href: "#level-small-jobs", label: "View training jobs" };
    else if (level.id === "level-1" && !level.code && setupPath) action = { href: setupPath, label: "Continue setup" };
    else if (level.training || level.application || level.job) {
      action = { href: continueUrl(base, level, setupPath), label: level.training ? "Open current mission" : level.application ? "Review application" : level.postingRoleId ? "Apply for this job" : "Review opportunity" };
    }
  }
  return <section className={s.page + " " + u.page}>{back}
    <LevelSummary number={number} title={level.name} status={level.status} description={[level.role, level.description].filter(Boolean).join(" · ")} progress={assignment ? undefined : level.progress}>
      {action && <LinkButton className={s.primary} href={action.href}>{action.label}</LinkButton>}{level.status === "Completed" && level.training && <Link href={link(base, "my-onboarding", { reference: level.training.reference })}>Review training</Link>}
      {accepted && materials?.data?.some(group => group.resources.some(item => item.category === "Training material")) &&
        <Link href={link(base, "training-resources") + "#job-training-" + accepted}>View training resources</Link>}
    </LevelSummary>
    {error && <Feedback>Some progress records are temporarily unavailable.</Feedback>}
    <div className={s.split}><div className={s.stack}>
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
        level.status === "Locked" ? <Unlock base={base} level={level} journey={journey}/> : <>
        {detail?.data && <><ul className={d.rows}>{detail.data.progress.map(activity => <li key={activity.id}>
          <Link href={link(base,"mission-details",{ reference:detail.data!.reference,activity:activity.id })}><span><strong>{activity.title}</strong><small>{activity.required ? "Required" : "Optional"} · {activity.phase.toLowerCase()}</small></span>
            <span>{activity.complete ? "Completed" : activity.actionable ? "Available" : activity.lockReason || activity.status.replaceAll("_"," ")}</span></Link></li>)}</ul>
          {detail.data.nextCursor && <Link href={link(base,"level-details",{...levelParams(level),after:detail.data.nextCursor})}>More missions</Link>}</>}
        {detail?.status === "UNAVAILABLE" && <Feedback>Assigned learning could not be loaded. <Anchor href={link(base, "level-details", { ...levelParams(level), ...(typeof props.query.after === "string" ? { after: props.query.after } : {}) })}>Reload level</Anchor></Feedback>}
        {!detail?.data && detail?.status !== "UNAVAILABLE" && !assignment && <p>{level.application ? "Open your application to review the current assignment and its next step."
          : level.postingRoleId && level.job?.roles?.[0] ? levelRequirementLabel(level.job.roles[0].minimumCompletedLevels)
          : "Review the published opportunity and its requirements before applying."}</p>}
        </>}
      </section>}
      </div>{summary}</div></section>;
}
