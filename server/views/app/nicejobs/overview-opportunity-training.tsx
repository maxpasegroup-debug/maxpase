import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, Building2, CalendarClock, ChevronLeft, ChevronRight, GraduationCap, MapPin, Megaphone, MessagesSquare, PlayCircle, Users, Video } from "lucide-react";
import { LinkButton } from "@client/components/ui/link-button";
import { Progress } from "@client/components/ui/primitives";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import { Disclosure } from "@client/components/ui/disclosure";
import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { Feedback } from "@client/components/ui/feedback";
import { Anchor, Link } from "@client/components/ui/navigation";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { practiceTopic, readPracticeEnrollments } from "@server/services/nicejobs/participant-practice";
import { readParticipantAssignments } from "@server/services/nicejobs/participant-assignments";
import { trainingJobsHref } from "@server/services/nicejobs/in-house-opportunity";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { trainingSessions } from "@server/services/nicejobs/training-sessions";
import { formatUserTime } from "@client/lib/timezone";
import sessions from "@client/app/app/nicejobs/training-sessions.module.css";
import type { OverviewPageProps } from "./overview-types";
import { applicationService } from "@server/services/nicejobs/applications";
import { jobMaterialFileHref, JobMaterialDetail, PostingMaterials } from "./posting-materials";
import layout from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/overview-opportunity.module.css";

const topics = [
  { key: "basics", title: "Onboarding & Basics", minutes: 15, icon: PlayCircle, lessons: [
    ["Find your work for today", "Open My Missions. Pick a task and read its expected outcome before you start."],
    ["Understand an assignment", "Open Opportunity Details. Identify the organisation, responsibilities and eligibility requirements for a role."],
    ["Plan your time", "Choose a realistic time for practice. Use your profile to update your availability and monthly target."]
  ] },
  { key: "aira", title: "AIRA Startup Skool Program Training", minutes: 45, icon: Building2, lessons: [
    ["Meet the learner", "Ask what the learner wants to build or learn. Summarise their answer and check that you understood."],
    ["Introduce PBA", "Use the approved AIRA Startup Skool program description to prepare a two-sentence introduction. Read it aloud."],
    ["Use the brochure", "Find the current program brochure in your assigned resources. Choose one activity that relates to the learner’s goal."],
    ["Explain the commitment", "Compare the published schedule with the learner’s availability. Write down any question that needs confirmation."],
    ["Discuss admission", "Walk through the published application steps. Direct questions about payment and eligibility to the approved program contact."],
    ["Agree a next step", "Ask whether the learner would like the official information or a follow-up conversation. Record only the next step they choose."]
  ] },
  { key: "nidus", title: "Defence Career Mentor Overview", minutes: 30, icon: GraduationCap, lessons: [
    ["Understand the learner’s aim", "Ask which defence-career pathway interests the learner and what preparation they have already done."],
    ["Explain the mentor role", "Practise explaining how a mentor helps a learner compare preparation pathways and find current information."],
    ["Check program requirements", "Use the current Nidus Academy material to identify prerequisites, dates and the official admissions contact."],
    ["Handle an unanswered question", "Write a short reply acknowledging the question and offering to check with the academy before following up."]
  ] },
  { key: "communication", title: "Communication & Counselling Skills", minutes: 40, icon: MessagesSquare, lessons: [
    ["Ask an open question", "Start a conversation with a question that invites more than a yes or no. Give the learner time to answer."],
    ["Listen and reflect", "Summarise the learner’s priorities in their own words and invite a correction."],
    ["Explain one benefit", "Connect one confirmed program feature to the learner’s stated goal. Use a specific example."],
    ["Respond to hesitation", "Ask what remains unclear. Offer a current source they can read in their own time."],
    ["Close respectfully", "Summarise the agreed action, ask for permission to follow up and thank the learner."]
  ] },
  { key: "outreach", title: "Marketing & Outreach", minutes: 20, icon: Megaphone, lessons: [
    ["Prepare an introduction", "Use approved material to draft a brief message explaining who you are and why you are reaching out."],
    ["Use the agreed channel", "Contact only assigned learners with the required permission. Use their preferred channel and time."],
    ["Record the outcome", "Update the authorised enquiry record with what happened and the next agreed action. Keep private information out of practice notes."]
  ] }
];

export type LearningTopic = {
  key: string; title: string; minutes: number; icon: typeof BookOpen; lessons: readonly (readonly string[])[];
};

type UpcomingSession = Awaited<ReturnType<typeof trainingSessions.upcoming>>[number];

function UpcomingSessions({ sessions: rows, timezone }: { sessions: UpcomingSession[]; timezone: string }) {
  if (!rows.length) return null;
  return <section className={layout.card} aria-labelledby="upcoming-training-sessions">
    <h2 id="upcoming-training-sessions"><CalendarClock size={18} aria-hidden="true"/> Scheduled live training</h2>
    <div className={sessions.upcoming}>{rows.map(row => <article className={sessions.upcomingItem} key={row.id}>
      <span className={sessions.dateBox} aria-hidden="true"><strong>{new Intl.DateTimeFormat("en-GB", { timeZone: row.timezone, day: "2-digit" }).format(row.startsAt)}</strong>
        <span>{new Intl.DateTimeFormat("en-GB", { timeZone: row.timezone, month: "short" }).format(row.startsAt)}</span></span>
      <div><h3>{row.title}</h3><p>{formatUserTime(row.startsAt, timezone)} · {row.division.name}</p>
        {row.facilitator && <p><Users size={13}/> {row.facilitator}</p>}
        {row.location && <p><MapPin size={13}/> {row.location}</p>}
        {row.description && <p>{row.description}</p>}</div>
      {row.joinUrl && <Anchor href={row.joinUrl} target="_blank" rel="noopener noreferrer"><Video size={15}/> Join online <ArrowUpRight size={14}/></Anchor>}
    </article>)}</div>
  </section>;
}

export function TrainingLibrary({ base, topicKey, library = topics, livePracticeTopic, assignedLessons, recommendation, nextActivity, sessions: upcomingSessions, children }: {
  nextActivity?: { label: string; title: string; context: string; action: string; href: string; progress?: number };
  base: string; topicKey?: string; library?: LearningTopic[]; livePracticeTopic?: string; assignedLessons?: ReactNode; recommendation?: ReactNode; sessions?: ReactNode; children?: ReactNode;
}) {
  const topic = library.find(item => item.key === topicKey);
  const page = base + "?view=training-resources";
  if (topic) {
    const Icon = topic.icon;
    return <section className={layout.page + " " + u.page}>
      <Link className={styles.back} href={page}><ChevronLeft size={16}/> My Training</Link>
      <header className={u.hero}><div className={u.meta}><Icon size={18} aria-hidden="true"/>Self-guided practice</div><h1 className={layout.heading}>{topic.title}</h1>
        {topic.lessons.length > 0 && <p>{topic.lessons.length} modules · {topic.minutes} min</p>}</header>
      {topic.lessons.length ? <section className={u.collection}><h2>Practice modules</h2><div className={styles.lessonList}>{topic.lessons.map(([title, instruction], index) =>
        <Disclosure key={title} title={title} defaultOpen={index === 0}><p>{instruction}</p></Disclosure>)}</div></section>
        : <p className={layout.card}>No modules are available for this guide yet.</p>}
      <Link className={styles.textAction} href={base + "?" + new URLSearchParams({view:"practice-room",...(livePracticeTopic ? {topic:livePracticeTopic} : {})})}>Enter the practice room <ArrowRight size={16}/></Link>
    </section>;
  }
  return <section className={layout.page + " " + u.page}>
    <header className={u.hero}><h1 className={layout.heading}>My Training</h1>
      {nextActivity ? <><div><p>{nextActivity.label}</p><h2>{nextActivity.title}</h2><p>{nextActivity.context}</p></div>
        {nextActivity.progress !== undefined && <Progress size="sm" aria-label="Training jobs completed" value={nextActivity.progress}/>}
        <LinkButton href={nextActivity.href} className={layout.button} endContent={<ArrowRight size={16} aria-hidden="true"/>}>{nextActivity.action}</LinkButton></>
        : <p>Find your assigned lessons, training jobs and live sessions here.</p>}
    </header>
    {recommendation}
    {upcomingSessions}
    {assignedLessons}
    {children}
  </section>;
}

const mediaLessonTitle = "Explore your job materials";

function assignedLessonVideo(groups: Awaited<ReturnType<typeof applicationService.jobResources>>) {
  for (const group of groups) {
    const video = group.resources.find(item => item.kind === "file" && item.mediaType === "VIDEO");
    if (video) return { id: video.id, title: video.title, job: group.title, reference: group.reference };
  }
}

async function MediaLesson({ base, userId }: Pick<OverviewPageProps, "base" | "userId">) {
  const result = await dashboardRead(() => applicationService.jobResources(userId));
  const video = assignedLessonVideo(result.data ?? []);
  const file = video && jobMaterialFileHref(base, video.id, { jobApplication: video.reference });
  return <article className={layout.page + " " + u.page}>
    <Link className={styles.back} href={base + "?view=training-resources"}><ChevronLeft size={16}/>My Training</Link>
    <header className={u.hero}><h1 className={layout.heading}>{mediaLessonTitle}</h1>
      {video && <p>{video.job} · Optional lesson</p>}
    </header>
    {video && file ? <>
      <section className={layout.card}><h2>Listen to the briefing</h2>
        <ResourceMedia type="AUDIO" title="Lesson briefing" src="/training/review-job-materials.mp3"/>
        <Disclosure title="Audio transcript"><p>Before you share a job resource, take a moment to review it. Play the introduction and listen for one detail you could explain in your own words. Then open the photo. What question would you ask to start the conversation?</p></Disclosure>
      </section>
      <section className={layout.card}><h2>Watch your job video</h2><p>{video.title}</p>
        <ResourceMedia type="VIDEO" title={video.title} src={file + "&preview=true"}/>
        <Anchor href={file}>Download video</Anchor>
      </section>
      <section className={layout.card}><h2>Explore the photo</h2><p>Select the photo to see it at full size.</p>
        <ResourceMedia type="IMAGE" title="Three people discussing a question around a laptop" src="/images/nicejobs-learn-together.webp"/>
      </section>
    </> : <Feedback>{result.status === "UNAVAILABLE" ? "Your job video could not be loaded. Refresh to try again." : "This lesson is available when your job has an assigned video."}</Feedback>}
  </article>;
}

export async function OverviewTraining({ base, query, context, userId, worker }: OverviewPageProps) {
  const topicKey = typeof query.topic === "string" ? query.topic : undefined;
  const page = base + "?view=training-resources";
  const canLearn = context.navigation.data?.training.own;
  if (topicKey === "media-lesson") return MediaLesson({ base, userId });
  if (typeof query.application === "string" && typeof query.material === "string") {
    return JobMaterialDetail({ userId, base, view: "training-resources", application: query.application, material: query.material });
  }
  const { page: assigned, enrollments, unavailable } = await readPracticeEnrollments(userId, canLearn);
  const retryHref = base + "?" + new URLSearchParams({ ...Object.fromEntries(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string")), view: "training-resources" });
  const retry = <Anchor href={retryHref}>Retry training</Anchor>;
  if (topicKey) {
    const allowed = new Set(enrollments.map(row => practiceTopic(row.opportunityCode)));
    const library = topics.filter(topic => topic.key !== "aira" && topic.key !== "nidus" || allowed.has(topic.key));
    if (library.some(topic => topic.key === topicKey)) return <TrainingLibrary base={base} topicKey={topicKey} library={library} livePracticeTopic={topicKey === "aira" || topicKey === "nidus" ? topicKey : "communication"}/>;
    return <section className={layout.page + " " + u.page}><h1 className={layout.heading}>My Training</h1>
      <Feedback>{unavailable || context.navigation.status === "UNAVAILABLE" ? <>Your learning access could not be checked. {retry}</> : "This guide is unavailable for your current learning path."}</Feedback>
      <Link href={page}>Back to learning</Link></section>;
  }
  const [liveSessions, practical, jobMaterials] = await Promise.all([
    dashboardRead(() => trainingSessions.upcoming(userId), "workspace_training"),
    worker ? dashboardRead(() => readParticipantAssignments(userId)) : null,
    dashboardRead(() => applicationService.jobResources(userId)),
  ]);
  const tracks = await Promise.all(enrollments.map(r=>dashboardRead(
    ()=>onboardingService.detail(userId,r.reference,true), "workspace_training")));
  const lessons = tracks.flatMap(track => track.data ? track.data.progress.map(item=>({item,track:track.data!})) : []);
  const approved = lessons.filter(({item})=>item.complete).sort((a,b)=>(b.item.completedAt?.getTime() ?? 0)-(a.item.completedAt?.getTime() ?? 0));
  const recommended = lessons.find(({item})=>item.actionable && !!item.startedAt) ?? lessons.find(({item,track})=>item.actionable && item.id===track.nextRequirement?.id) ?? lessons.find(({item})=>item.actionable);
  const lessonUrl = (reference:string,activity:string) => base+"?"+new URLSearchParams({view:"mission-details",reference,activity});
  const { AdvisorAssignedLessons } = await import("./advisor-training");
  const assignedLessons = await AdvisorAssignedLessons({ userId, base, query });
  const assignments = practical?.data ?? [];
  const hasLessonVideo = Boolean(assignedLessonVideo(jobMaterials.data ?? []));
  const jobTraining = (jobMaterials.data ?? []).map(group => ({
    ...group, resources: group.resources.filter(item => item.category === "Training material"),
  })).filter(group => group.resources.length > 0);
  const openAssignment = recommended ? undefined : assignments.find(row => row.completed < row.total);
  const otherAssignments = assignments.filter(row => row.id !== openAssignment?.id);
  const nextActivity = recommended ? {
    label: "Recommended next lesson", title: recommended.item.title, context: recommended.track.title,
    action: recommended.item.startedAt ? "Resume lesson" : "Start lesson", href: lessonUrl(recommended.track.reference, recommended.item.id),
  } : openAssignment ? {
    label: "Practical training", title: openAssignment.title, context: openAssignment.completed + " of " + openAssignment.total + " jobs completed",
    action: "Open training jobs", href: trainingJobsHref(base, openAssignment.id, openAssignment.templateCode), progress: 100 * openAssignment.completed / openAssignment.total,
  } : undefined;
  return <TrainingLibrary base={base} assignedLessons={assignedLessons} nextActivity={nextActivity}
    recommendation={<>
      {otherAssignments.length > 0 && <section className={layout.card}><h2>Practical training</h2>
        <p>Open a level to work on its assigned small jobs.</p>
        <ul className={styles.trainingLevels}>{otherAssignments.map(assignment => {
          return <li key={assignment.id}><Link href={trainingJobsHref(base, assignment.id, assignment.templateCode)}>
            <span><strong>{assignment.title}</strong><small>{assignment.total ? assignment.completed + " of " + assignment.total + " jobs completed" : "Awaiting your first job"}</small>{assignment.total > 0 && <Progress size="sm" aria-label={assignment.title + " training progress"} value={100 * assignment.completed / assignment.total}/>}</span>
            <ArrowRight size={16} aria-hidden="true"/></Link></li>;
        })}</ul></section>}
      {practical?.status === "UNAVAILABLE" && <Feedback>Practical training could not be loaded. {retry}</Feedback>}
    </>}
    sessions={liveSessions.data?.length ? <UpcomingSessions sessions={liveSessions.data} timezone={context.account.timezone}/> :
      liveSessions.status === "UNAVAILABLE" ? <Feedback>Live training sessions could not be loaded. {retry}</Feedback> : null}>
    {hasLessonVideo && <Link className={styles.textAction} href={page + "&topic=media-lesson"}>
      <PlayCircle size={18} aria-hidden="true"/>{mediaLessonTitle}<ChevronRight size={16} aria-hidden="true"/>
    </Link>}
    {jobTraining.length > 0 &&
      <section className={u.collection} aria-labelledby="job-training-heading"><h2 id="job-training-heading">Training by job</h2>
        {jobTraining.map(group => <div key={group.reference} id={"job-training-" + group.reference} className={layout.card}>
          <PostingMaterials base={base} title={group.title} resources={group.resources} access={{jobApplication:group.reference}}/></div>)}
      </section>}
    {jobMaterials.status === "UNAVAILABLE" && <Feedback>Job training resources could not be loaded. {retry}</Feedback>}
    {jobMaterials.status !== "UNAVAILABLE" && !jobTraining.length && !practical?.data?.length && !assignedLessons && !enrollments.length && practical?.status !== "UNAVAILABLE" && !unavailable && context.navigation.status !== "UNAVAILABLE" &&
      <section className={layout.card}><h2>Assigned training</h2><p>No opportunity training has been assigned yet.</p></section>}

    {(tracks.some(track => track.status === "UNAVAILABLE") || context.navigation.status === "UNAVAILABLE" || (unavailable && assigned?.status !== "UNAVAILABLE")) &&
      <Feedback tone="warning">Some personal learning records could not be loaded. {retry}</Feedback>}
    {lessons.length>0 && <section className={layout.card}><h2>Your learning path</h2><ul className={u.rows}>{lessons.map(({track,item})=>
       <li key={item.id}><Link href={lessonUrl(track.reference,item.id)}><span>{item.title}<small>{item.contentType ?? item.phase} · {item.complete ? "Completed" : item.status==="SUBMITTED" ? "Awaiting review" : item.actionable ? "Available" : "Locked"}</small></span><ChevronRight size={16}/></Link></li>)}</ul></section>}
    {approved.length>0 && <section className={layout.card}><h2>Learning history</h2><ul>{approved.slice(0,10).map(({track,item})=><li key={item.id}>
      <Link href={lessonUrl(track.reference,item.id)}>{item.title}</Link>{item.completedAt && <> · {item.completedAt.toISOString().slice(0,10)}</>}</li>)}</ul></section>}
    {assigned && (assigned.status === "UNAVAILABLE" ? <Feedback>Assigned training could not be loaded. {retry}</Feedback> :
      !!assigned.data?.records.length && <section className={layout.card}><h2>Assigned training</h2>
        <div className={styles.choices}>{assigned.data.records.map(row =>
          <Link key={row.reference} href={base + "?view=my-onboarding&reference=" + encodeURIComponent(row.reference)}><BookOpen size={17}/>{row.title}<ArrowRight size={15}/></Link>)}</div>
        {assigned.data.nextCursor && <Link href={base + "?view=my-onboarding&section=records"}>All assigned training</Link>}</section>)}
  </TrainingLibrary>;
}
