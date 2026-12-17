import { JoinedJobJourneys, jobJourneyHref } from "./job-journey";
import { levelRequirementLabel } from "@client/lib/job-level-requirement";
import { opportunityHref as link } from "./opportunity-browse";
import { employeeService } from "@server/services/nicejobs/employee";
import { applicationService } from "@server/services/nicejobs/applications";
import { formatUserTime } from "@client/lib/timezone";
import { earningPlanSetupHref, nextPlanningStep, participantSignupBase } from "@server/services/nicejobs/journey-profile";
import { readParticipantJourney } from "@server/services/nicejobs/participant-journey-read";
import { ArrowLeft, ArrowRight, Flag, LockKeyhole } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Progress } from "@client/components/ui/primitives";
import { JourneyMapView } from "@client/app/app/nicejobs/journey-map-view";
import { LevelSummary, type LevelStep } from "./level-summary";
import { applicationLevelStep, levelUnlockPlan, UnlockRequirements } from "./level-unlock";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import { JourneyHeading } from "./journey-heading";
import { JourneyMonthlyPlan } from "./journey-monthly-plan";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { currentEarningsMonth, formatOverviewMoney, readMonthlyEarnings } from "@server/services/nicejobs/overview-progress";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import type { OverviewPageProps } from "./overview-types";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import d from "@client/app/app/nicejobs/demo-level.module.css";
import sidebar from "@client/app/app/nicejobs/journey-sidebar.module.css";

const states = { Completed: "completed", Active: "active", Available: "available", Locked: "locked", "Coming soon": "locked" } as const;
const levelParams = (level: ParticipantLevel): Record<string, string> => level.assignment ? { level: level.id, assignmentId: level.assignment.id } : { level: level.id };
const levelLink = (base: string, level: ParticipantLevel) => link(base, "level-details", levelParams(level));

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
  const setupBase = participantSignupBase(base);
  const nextStep = nextPlanningStep(account.journey, account.target, base);
  const setupPath = nextStep?.href;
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
  const summary = <aside className={s.stack}>
    <JourneyMonthlyPlan base={base} target={account.target ? formatOverviewMoney(BigInt(account.target) * 100n) : undefined}
      earnings={finance?.data?.earnedMinor != null ? formatOverviewMoney(finance.data.earnedMinor) : undefined} admissions={finance?.data?.admissions}/>
    {next && (map || selected?.id !== next.id) && <section className={sidebar.card} aria-label="Next unlock">
      <header className={sidebar.unlockHeading}><h2><LockKeyhole size={17} aria-hidden="true"/>Next unlock</h2><span>Level {levels.indexOf(next) + 1}</span></header>
      <h3 className={sidebar.unlockName}>{next.name}</h3>
      <UnlockRequirements plan={levelUnlockPlan(base, next, journey)} compact/>
      <Link className={sidebar.footer} href={levelLink(base, next)}>View requirements <ArrowRight size={15} aria-hidden="true"/></Link>
    </section>}
  </aside>;
  if (map) return <section className={s.page}><JourneyHeading base={base} levelNumber={levels.indexOf(active) + 1} levelCount={levels.length} name={active.name} status={active.status}
    actionHref={active.status === "Completed" ? levelLink(base, active) : continueUrl(base, active, setupPath)}
    actionLabel={active.status === "Completed" ? "Review " + active.name : active.assignment ? "Open training jobs" : "Continue journey"}/>
    {props.realm === "jobs" && journey.applications.data?.records.some(row => row.status === "OFFER_ACCEPTED") &&
      <section className={s.panel}><h2>Your job journeys</h2><JoinedJobJourneys base={base} userId={userId}/></section>}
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
    <LevelSummary number={number} title={level.name} status={level.status} description={level.description}
      step={{ href: link(base, "journey-map"), label: "View journey map", description: "This level is coming soon. Choose an available level to continue." }}/></section>;
  const detail = level.training && level.status !== "Locked" ? await dashboardRead(() => onboardingService.detail(userId, level.training!.reference, true, typeof props.query.after === "string" ? props.query.after : undefined)) : null;
  const jobsAfter = typeof props.query.jobsAfter === "string" ? props.query.jobsAfter : undefined;
  const assignment = level.assignment;
  const accepted = level.application?.status === "OFFER_ACCEPTED" ? level.application.reference : undefined;
  const [jobs, materials] = await Promise.all([
    assignment ? dashboardRead(() => employeeService.work(userId, { workspaceId: assignment.id, view: "level", limit: 15, after: jobsAfter })) : null,
    accepted ? dashboardRead(() => applicationService.jobResources(userId, accepted)) : null,
  ]);
  const unlock = level.status === "Locked" ? levelUnlockPlan(base, level, journey) : null;
  const welcome = level.id === "level-1" && !level.code;
  const showAboutPanel = !assignment && !unlock && !welcome && !detail;
  let step: LevelStep;
  if (unlock) {
    step = unlock.step;
  } else if (level.status === "Completed") {
    step = nextChapter ? { href: levelLink(base, nextChapter), label: "Continue to " + nextChapter.name, description: "You’ve completed this level. Your next available chapter is ready." }
      : { href: link(base, "journey-map"), label: "Return to journey map", description: "You’ve completed this level. Explore your other chapters on the map." };
  } else if (assignment && assignment.total === 0 && !level.training) {
    step = { href: link(base, "journey-map"), label: "View journey map", description: "No practical jobs have been assigned yet. Check your journey for other available levels." };
  } else if (assignment && assignment.total > 0) {
    const nextJob = jobs?.data?.records.find(job => job.status === "IN_PROGRESS") ?? jobs?.data?.records.find(job => job.status === "TODO");
    step = nextJob
      ? { href: link(base, "mission-details", { task: nextJob.id, ...levelParams(level), ...(jobsAfter && { jobsAfter }) }), label: "Open training job", description: nextJob.title }
      : { href: "#level-small-jobs", label: "View training jobs", description: "Check your assigned practical jobs and their status." };
  } else if (welcome && nextStep && setupPath) {
    step = { href: setupPath, label: "Continue setup", description: nextStep.title + "." };
  } else if (level.training) {
    const activity = detail?.data?.nextRequirement ?? detail?.data?.progress.find(item => !item.complete && item.actionable);
    step = activity ? { href: link(base, "mission-details", { reference: level.training.reference, activity: activity.id }), label: "Open current mission", description: activity.title }
      : { href: link(base, "mission-details", { reference: level.training.reference }), label: "Open current mission", description: "Review your training record for the current phase." };
  } else if (level.application) {
    step = applicationLevelStep(base, level.application);
  } else if (level.job) {
    step = { href: continueUrl(base, level), label: level.postingRoleId ? "Apply for this job" : "Review opportunity", description: "Review the role and its terms before applying." };
  } else {
    step = { href: link(base, "journey-map"), label: "View journey map", description: "Choose an available level to continue." };
  }
  return <section className={s.page + " " + u.page}>{back}
    <LevelSummary number={number} title={level.name} status={level.status} role={level.role} description={showAboutPanel ? undefined : level.description}
      progress={assignment ? undefined : level.progress} step={step}>
      {level.status === "Completed" && level.training && <Link href={link(base, "my-onboarding", { reference: level.training.reference })}>Review training</Link>}
      {accepted && props.realm === "jobs" && <Link href={jobJourneyHref(base, accepted)}>View job lessons</Link>}
      {accepted && materials?.data?.some(group => group.resources.some(item => item.category === "Training material")) &&
        <Link href={link(base, "training-resources") + "#job-training-" + accepted}>View training resources</Link>}
    </LevelSummary>
    {error && <Feedback>Some progress records are temporarily unavailable.</Feedback>}
    <div className={s.split}><div className={s.stack}>
      {showAboutPanel && <section className={s.panel}><h2>About this level</h2><p>{level.description}</p>
        {level.postingRoleId && level.job?.roles?.[0] && <p>{levelRequirementLabel(level.job.roles[0].minimumCompletedLevels)}</p>}
      </section>}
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
      {(unlock || welcome || detail) && <section className={s.panel}><h2 className={s.withIcon}>{unlock ? <LockKeyhole size={17} aria-hidden="true"/> : <Flag size={17} aria-hidden="true"/>}{unlock ? "Unlock requirements" : assignment ? "Supporting lessons" : "Level missions"}</h2>
      {welcome ? <ul className={d.rows}>{[["Create your account",true,link(base,"worker-profile")],["Complete your participant profile",profile,setupBase+"about-you"],
        ["Explore the opportunity ecosystem",!!account.journey.ecosystemComplete,setupBase+"next"],
        ["Set your monthly goal and daily time",target && !!account.journey.preferences,earningPlanSetupHref(base)],
        ["Review your personal earning plan",!!(account.journey.initialPlanComplete || account.journey.plan),setupBase+"target-complete"]].map(([label,done,path]) =>
        <li key={String(label)}><Link href={String(path)}><strong>{label}</strong><small>{done ? "Completed" : "Available"} · Required</small></Link></li>)}</ul> :
        unlock ? <UnlockRequirements plan={unlock}/> : <>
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
