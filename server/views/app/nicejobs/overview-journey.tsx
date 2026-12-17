import { JoinedJobJourneys } from "./job-journey";
import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { READ_BUDGET } from "@server/services/domain/query-bounds";
import { randomUUID } from "node:crypto";
import { ArrowRight, ArrowUpRight, BookOpen, BriefcaseBusiness, FileText, Headphones, ListChecks } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import { Feedback } from "@client/components/ui/feedback";
import { TodayDashboard } from "./today-dashboard";
import { ParticipantLevels } from "./participant-levels";
import { StartLearning } from "@client/app/app/nicejobs/lesson-checkpoint";
import { ContentPreview } from "@client/app/app/nicejobs/content-preview";
import { EmployeeCommand } from "@client/app/app/nicejobs/employee-form";
import { OnboardingCommand } from "@client/app/app/nicejobs/onboarding-form";
import { MissionBack, MissionList, PracticeDetail, type MissionSummary } from "@client/app/app/nicejobs/overview-journey-missions";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { employeeService, localDay } from "@server/services/nicejobs/employee";
import { latestJobPostings, readMissionJobs, readParticipantJourney, readParticipantEnrollments, readTrainingMissions } from "@server/services/nicejobs/participant-journey-read";
import { JobBoard } from "./posted-job-list";
import board from "@client/app/app/nicejobs/participant-job-board.module.css";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { dailyMentor, participantNextStep } from "@server/services/nicejobs/daily-mentor";
import { currentEarningsMonth, readTodayPipeline, readMonthlyEarnings } from "@server/services/nicejobs/overview-progress";
import { readPublicIntroCatalog } from "@server/services/nicejobs/public-catalog";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import { MissionActivity } from "./mission-activity";
import type { OverviewPageProps } from "./overview-types";
import s from "@client/app/app/nicejobs/overview-journey.module.css";

function href(base: string, view: string, extra: Record<string, string> = {}) {
  return base + "?" + new URLSearchParams({ view, ...extra }).toString();
}
function value(props: OverviewPageProps, key: string) {
  const item = props.query[key];
  return typeof item === "string" ? item : undefined;
}

async function Today({ userId, context, base, worker, realm }: OverviewPageProps) {
  const { account, navigation } = context;
  const [space, finance, pipeline] = await Promise.all([
    readParticipantJourney(userId, account.journey, !!account.target, navigation.data?.training.own),
    navigation.data?.canReadOwnWallet ? dashboardRead(() => readMonthlyEarnings(userId, currentEarningsMonth(account.planTimezone))) : null,
    worker ? dashboardRead(() => readTodayPipeline(userId)) : null
  ]);
  const { action, workProgress } = await dailyMentor(userId, worker, space, { target: account.target, vision: account.vision, minutes: account.journey.preferences?.minutes });
  const next = participantNextStep(base, action, worker, account.journey, account.target, !!space.applications.data?.records.some(row => row.status === "OFFER_ACCEPTED"));
  const target = account.target;
  const earned = finance?.data?.earnedMinor ?? null;
  const goalMinor = target ? BigInt(target) * 100n : null;
  const remaining = goalMinor !== null && earned !== null ? (earned >= goalMinor ? 0n : goalMinor - earned) : null;
  const percentage = goalMinor && earned !== null ? Number(100n * earned / goalMinor) : null;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: account.timezone, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const application = !next.planning && action.action === "apply"
    ? space.applications.data?.records.find(row => row.reference === action.reference) : undefined;
  const description = application?.status === "DRAFT" ? "Finish your answers and submit when you’re ready."
    : application ? "Open your application to see its status and any steps waiting for you." : next.description;
  return <TodayDashboard base={base} name={account.name} greeting={greeting}
    jobBoard={realm === "jobs" && space.published.status !== "UNAUTHORIZED" && <JobBoard base={base} title="Latest jobs"
      timezone={account.timezone} retryHref={href(base, "home")} openings={space.published.data ? latestJobPostings(space.published.data.records) : null}/>}
    date={new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: account.timezone }).format(new Date())}
    jobJourneys={realm === "jobs" && space.applications.data?.records.some(row => row.status === "OFFER_ACCEPTED") ? await JoinedJobJourneys({ userId, base }) : undefined}
    levels={space.error ? [] : space.levels.map(level => ({ name: level.name, state: level.status,
      href: href(base, "level-details", { level: level.id, ...(level.assignment && { assignmentId: level.assignment.id }) }) }))}
    intro={space.error ? "Level progress is temporarily unavailable." : "Level " + (space.levels.indexOf(space.active)+1) + " · " + space.active.name}
    active={worker ? pipeline?.data?.activeCount : navigation.status === "AVAILABLE" ? 0 : undefined}
    pipeline={pipeline?.data?.pipeline ? pipeline.data.pipeline.open + " open enquiries of " + pipeline.data.pipeline.total + " · " + pipeline.data.pipeline.roles.join(" and ")
      : pipeline?.status === "UNAVAILABLE" ? "Admission pipeline temporarily unavailable" : undefined}
    progress={workProgress && workProgress.total > 0 ? Math.floor(100 * workProgress.completed / workProgress.total) : undefined}
    target={target} earned={earned} remaining={remaining} percentage={percentage}
    admissionLabel={finance?.data ? finance.data.admissions + (finance.data.admissions === 1 ? " verified admission" : " verified admissions") : undefined}
    earningsUnavailable={finance?.status === "UNAVAILABLE"}
    title={next.title} description={description} button={application?.status === "DRAFT" ? "Continue application" : next.button} missionHref={next.href} retry={action.action === "retry" && !next.planning}/>;
}

type Training = Awaited<ReturnType<typeof onboardingService.detail>>;
type Task = Awaited<ReturnType<typeof employeeService.work>>["records"][number];
async function readMissions({ userId, worker, context, base }: OverviewPageProps) {
  const [work, enrollments] = await Promise.all([
    worker ? dashboardRead(() => employeeService.participantWork(userId)) : null,
    context.navigation.data?.training.own ? dashboardRead(() => readParticipantEnrollments(userId)) : null
  ]);
  const missions: MissionSummary[] = [];
  let incomplete = false, trainingUnavailable = false;
  for (const enrollment of enrollments?.data?.records ?? []) {
    if (enrollment.status === "CANCELLED") continue;
    if (missions.length >= READ_BUDGET) { incomplete=true; break; }
    const detail = await dashboardRead(() => readTrainingMissions(userId,enrollment.reference), "workspace_training");
    if (!detail.data) { if (detail.status === "UNAVAILABLE") trainingUnavailable=true; continue; }
    for (const activity of detail.data.progress) {
      if (missions.length >= READ_BUDGET) { incomplete=true; break; }
      missions.push({ key: activity.id, title: activity.title, subtitle: activity.expectedOutcome || activity.text || detail.data.title, group: "learn",
        opportunity:detail.data.title, required:activity.required, minutes:activity.practiceMinutes, category:activity.contentType ?? activity.phase,
        status:activity.complete ? "Completed" : activity.status === "SUBMITTED" ? "Pending Verification" : !activity.actionable ? "Locked" : activity.startedAt || activity.attempt ? "In Progress" : "Available",
        actionLabel:activity.complete ? "Review" : activity.status === "SUBMITTED" ? "View status" : !activity.actionable ? "Requirements" : activity.startedAt ? "Resume" : "Open",
        href: href(base, "mission-details", { reference: detail.data.reference, activity: activity.id }),
        scheduled: !!activity.scheduledDate, due: activity.scheduledDate ?? (activity.dueAt && localDay(activity.dueAt, context.account.timezone)), completed: activity.complete,
        completedDay: activity.completedAt && localDay(activity.completedAt, context.account.timezone) });
    }
  }
  for (const task of work?.data?.records ?? []) {
    missions.push({ key: task.id, title: task.title, subtitle: task.lockReason ?? task.description ?? task.status.replaceAll("_", " "), group: "work", required:true,category:task.isLevelTraining ? "Practical training" : "Assigned work",opportunity:task.opportunity,
      status:task.status === "COMPLETED" ? "Completed" : !task.actionable ? "Locked" : task.status === "IN_PROGRESS" ? "In Progress" : task.status === "TODO" ? "Available" : "Locked",
      actionLabel:task.status==="COMPLETED" ? "Review" : !task.actionable ? "View details" : task.status==="IN_PROGRESS" ? "Resume" : "Start",
      href: href(base, "mission-details", { task: task.id }), due: task.dueDate && localDay(task.dueDate, context.account.timezone),
      completed: task.status === "COMPLETED", completedDay: task.completionDate && localDay(task.completionDate, context.account.timezone) });
  }
  return { missions, incomplete,
    unavailable: context.navigation.status === "UNAVAILABLE" || work?.status === "UNAVAILABLE" || enrollments?.status === "UNAVAILABLE" || trainingUnavailable };
}
async function Missions(props: OverviewPageProps) {
  const [{ missions, unavailable, incomplete }, openings] = await Promise.all([
    readMissions(props),
    props.realm === "jobs" && props.context.navigation.status === "AVAILABLE" ? dashboardRead(() => readMissionJobs(props.userId)) : null,
  ]);
  const filters = Object.fromEntries(Object.entries(props.query).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const showJobs = openings && openings.status !== "UNAUTHORIZED";
  return <div className={s.page}><header className={board.hero}>
    <h1>{showJobs ? "Jobs & missions" : "My missions"}</h1>
    <nav aria-label="On this page">{showJobs && <Anchor href="#job-openings"><BriefcaseBusiness size={16} aria-hidden="true"/>Job openings</Anchor>}
      <Anchor href="#mission-board"><ListChecks size={17} aria-hidden="true"/>My missions</Anchor></nav>
  </header>
    {showJobs && <JobBoard base={props.base} title="Job openings" timezone={props.context.account.timezone}
      retryHref={href(props.base, "missions", filters)} openings={openings.data}/>}
    <section id="mission-board" aria-labelledby="my-missions" className={board.missions}>
      <header className={board.boardHead}><h2 id="my-missions"><ListChecks size={23} aria-hidden="true"/>My missions</h2>
        <Link href={href(props.base, "training-resources")}>Training resources <ArrowRight size={16} aria-hidden="true"/></Link></header>
      {unavailable && <Feedback tone="warning">Some assigned missions could not be loaded. <Anchor className={s.inlineAction} href={href(props.base, "missions", filters)}>Retry mission list</Anchor></Feedback>}
      {(!unavailable || missions.length > 0) && <MissionList userId={props.userId} base={props.base} today={localDay(new Date(), props.context.account.timezone)} missions={missions}
        showPractice={!missions.length} tab={value(props, "tab") ?? "today"} truncated={incomplete}/>}
    </section></div>;
}

function Resources({ base }: { base: string }) {
  return <aside className={s.panel}><h2>Resources</h2>{[
    { label: "Training & Resources", view: "training-resources", Icon: BookOpen }, { label: "Practice scripts", view: "practice-room", Icon: Headphones },
    { label: "Opportunity details", view: "opportunity-details", Icon: FileText }
  ].map(({ label, view, Icon }) => <Link prefetch={false} key={view} className={s.resource} href={href(base, view)}><Icon size={16}/>{label}<ArrowRight size={14}/></Link>)}</aside>;
}
function TrainingDetail({ detail, activity, props }: { detail: Training; activity: Training["progress"][number]; props: OverviewPageProps }) {
  const record = { realm:props.realm,reference:detail.reference,activityId:activity.id,second:activity.playbackSecond };
  const accessible = activity.actionable || activity.complete || !!activity.attempt;
  return <MissionActivity caption={detail.title + " · " + activity.phase.replaceAll("_", " ")} title={activity.title}
    status={activity.complete ? "Completed" : activity.status === "SUBMITTED" ? "Pending Verification" : !activity.actionable ? "Locked" : activity.startedAt ? "In Progress" : "Available"}
    resources={<Resources base={props.base}/>} introduction={<>{accessible && activity.learningText && <p>{activity.learningText}</p>}
    {accessible && activity.resource && <ContentPreview realm={props.realm} base={props.base} versionId={activity.resource.id} management={false} applicationReference={detail.reference} learningRecord={activity.actionable ? record : undefined}
      filename={activity.resource.file.filename} mime={activity.resource.file.mime} captions={activity.resource.captions} transcript={activity.resource.transcript}/>}
    {accessible && activity.link && <ResourceMedia src={activity.link} title={activity.title} type={activity.contentType} record={activity.actionable ? record : undefined}/>}{accessible && activity.link && <Link href={activity.link} target="_blank" rel="noopener noreferrer" className={s.textLink}>Open lesson <ArrowUpRight size={15}/></Link>}
    </>}>
    {accessible && <p>{activity.text || activity.expectedOutcome || activity.title}</p>}
    {accessible && activity.evidenceRequirements && <p>{activity.evidenceRequirements}</p>}
    {activity.actionable && !activity.startedAt && !activity.attempt ? <StartLearning record={record}/> : activity.actionable && (!activity.privateContent || activity.resource) ? <OnboardingCommand realm={props.realm} own
      command={{ applicationReference: detail.reference, revision: detail.revision, operation: activity.phase === "ORIENTATION" ? "COMPLETE_LESSON" : activity.phase === "ASSESSMENT" ? "SUBMIT_ASSESSMENT" : "SUBMIT_ACTIVITY", progressId: activity.id, idempotencyKey: randomUUID() }}
      label={activity.attempt && activity.form ? "Retry assessment" : activity.form ? "Submit assessment" : activity.evidenceRequired ? "Submit evidence" : "Mark as Completed"} form={activity.form} evidence={!!activity.evidenceRequired}/> :
      <p className={s.note}>{activity.lockReason || (activity.complete ? "Completed" : activity.status.replaceAll("_", " "))}</p>}
    {activity.form && <small>Attempts used: {activity.attempt} of {activity.maxAttempts}</small>}
    {activity.submissions.length>0 && <section><h3>Submission history</h3><ul>{activity.submissions.map(row=><li key={row.id}>{row.result.replaceAll("_"," ")} · {row.submittedAt.toISOString().slice(0,10)}
      {row.score!==null && <> · Score {row.score}</>}{row.feedback && <p>{row.feedback}</p>}</li>)}</ul></section>}
    <nav className={s.tabs} aria-label="Lesson navigation">{activity.previousId && <Link href={href(props.base,"mission-details",{reference:detail.reference,activity:activity.previousId})}>Previous lesson</Link>}
      {activity.nextId && <Link href={href(props.base,"mission-details",{reference:detail.reference,activity:activity.nextId})}>Next lesson</Link>}</nav>
    {detail.nextRequirement && detail.nextRequirement.id!==activity.id && <Link className={s.textLink} href={href(props.base,"mission-details",{reference:detail.reference,activity:detail.nextRequirement.id})}>Continue to {detail.nextRequirement.title}</Link>}
    <Link className={s.textLink} href={href(props.base, "my-onboarding", { reference: detail.reference })}>Full training record <ArrowRight size={14}/></Link>
  </MissionActivity>;
}
function WorkDetail({ task, canPerform, lockReason, props, evidence }: { lockReason:string|null; evidence: {id:string;text:string;date:Date}[]; task: Pick<Task, "id" | "title" | "status" | "description" | "priority" | "revision" | "evidenceRequired" | "isLevelTraining">; canPerform: boolean; props: OverviewPageProps }) {
  return <MissionActivity caption={(task.isLevelTraining ? "Practical training" : "Assigned work") + " · " + task.priority} title={task.title} status={task.status === "TODO" ? "To do" : task.status === "IN_PROGRESS" ? "In Progress" : task.status === "COMPLETED" ? "Completed" : task.status.replaceAll("_", " ").toLowerCase()} resources={<Resources base={props.base}/>}>
    <p>{task.description ?? "Check with your manager for the task instructions."}</p>
    {evidence.length>0 && <section><h3>Submitted evidence</h3>{evidence.map(row=><p key={row.id}>{row.text || "Evidence recorded"} · {row.date.toISOString().slice(0,10)}</p>)}</section>}
    {canPerform && task.status==="TODO" ? <EmployeeCommand realm={props.realm} label="Start task" command={{ operation:"TASK_STATE", taskId:task.id,revision:task.revision,to:"IN_PROGRESS",idempotencyKey:randomUUID() }}/> : canPerform && task.status==="IN_PROGRESS" ? <EmployeeCommand realm={props.realm} label="Mark as Completed"
      command={{ operation: "TASK_STATE", taskId: task.id, revision: task.revision, to: "COMPLETED", idempotencyKey: randomUUID() }}
      fields={[{ name: "evidence", label: "Completion evidence", type: "textarea", required: task.evidenceRequired }]}/> : <p>{lockReason ?? task.status.replaceAll("_", " ")}</p>}
    <Link className={s.textLink} href={href(props.base, "work-sops", { type: "TASK", resourceId: task.id })}>Related instructions <ArrowRight size={14}/></Link>
  </MissionActivity>;
}
async function IntroMedia({ base, language }: { base: string; language: string }) {
  const catalog = await dashboardRead(() => readPublicIntroCatalog(process.env.NODE_ENV === "development"));
  const recording = catalog.data?.items.find(row => row.languageCode === language) ?? catalog.data?.items.find(row => row.languageCode === "en");
  if (!recording) return <p>The recording is currently unavailable. Use the talking points to practise your introduction.</p>;
  const source = (base.startsWith("/sites/jobs") ? "/sites/jobs" : "") + "/intro-media/" + encodeURIComponent(recording.languageCode) + "/media";
  return <div><span>{recording.title}</span>
    <ResourceMedia src={source} type={recording.mediaType} title={recording.title}/>
  </div>;
}
async function MissionDetails(props: OverviewPageProps) {
  const { userId, worker, context, base } = props;
  const taskId = value(props, "task"), reference = value(props, "reference"), activityId = value(props, "activity");
  const starter = value(props, "practice") ?? "learn";
  let content;
  let unavailable = !!(reference || taskId) && context.navigation.status === "UNAVAILABLE";
  if (reference && context.navigation.data?.training.own) {
    const record = await dashboardRead(() => onboardingService.detail(userId, reference, true, undefined, {activityId}), "workspace_training");
    unavailable = record.status === "UNAVAILABLE";
    const detail = record.data;
    const activity = detail?.progress.find(item => item.id === (activityId || detail.nextRequirement?.id)) ?? (!activityId ? detail?.progress[0] : null);
    if (detail && activity) content = <TrainingDetail props={props} detail={detail} activity={activity}/>;
    else if (detail && !activityId) content = <section className={u.hero}><h1>{detail.title}</h1><p>Open your training record for the current phase, requirements and next steps.</p><LinkButton href={href(base, "my-onboarding", { reference })} className={s.primary}>Open training</LinkButton></section>;
  } else if (taskId && worker) {
    const { data, status } = await dashboardRead(() => employeeService.ownTask(userId, taskId));
    unavailable = status === "UNAVAILABLE";
    if (data) content = <WorkDetail props={props} {...data}/>;
  } else if (!reference && !taskId) {
    content = <PracticeDetail key={starter} userId={userId} base={base} worker={worker} today={localDay(new Date(), context.account.timezone)} practiceId={starter}
      media={starter === "learn" ? <IntroMedia base={base} language={context.account.introductionLanguage}/> : null}/>;
  }
  const retryParams = Object.fromEntries(Object.entries(props.query).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return <div className={s.page + " " + u.page}>{taskId && /^level-[1-5]$/.test(value(props, "level") ?? "") ? <Link className={s.back} href={href(base, "level-details", {
      level: value(props, "level")!, ...(value(props, "assignmentId") ? { assignmentId: value(props, "assignmentId")! } : {}), ...(value(props, "jobsAfter") ? { jobsAfter: value(props, "jobsAfter")! } : {}),
    }) + "#level-small-jobs"}>Back to level</Link> : <MissionBack base={base}/>}
    {content ?? <section className={s.panel}><h1>{taskId ? "Small job details" : "Mission details"}</h1>
      {unavailable ? <Feedback tone="warning">Your mission could not be loaded. <Anchor href={href(base, "mission-details", retryParams)}>Retry mission</Anchor></Feedback>
        : <Feedback>This mission is unavailable. <Link href={href(base, "missions")}>Choose another mission</Link></Feedback>}</section>}</div>;
}
export function OverviewJourney(props: OverviewPageProps) {
  switch (props.view) {
    case "journey-map": case "level-details": return <ParticipantLevels {...props}/>;
    case "missions": return <Missions {...props}/>;
    case "mission-details": return <MissionDetails {...props}/>;
    default: return <Today {...props}/>;
  }
}
