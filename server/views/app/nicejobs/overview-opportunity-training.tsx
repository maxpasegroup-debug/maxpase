import type { ReactNode } from "react";
import { ArrowRight, BookOpen, Building2, ChevronLeft, ChevronRight, GraduationCap, Megaphone, MessagesSquare, PlayCircle } from "lucide-react";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { practiceTopic, readPracticeEnrollments } from "@server/services/nicejobs/participant-practice";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import type { OverviewPageProps } from "./overview-types";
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

export function TrainingLibrary({ base, topicKey, library = topics, livePracticeTopic, assignedLessons, children }: {
  base: string; topicKey?: string; library?: LearningTopic[]; livePracticeTopic?: string; assignedLessons?: ReactNode; children?: ReactNode;
}) {
  const topic = library.find(item => item.key === topicKey);
  const page = base + "?view=training-resources";
  if (topic) {
    const Icon = topic.icon;
    return <section className={layout.page}>
      <Link className={styles.back} href={page}><ChevronLeft size={16}/> My Training</Link>
      <header><span className={styles.topicIcon}><Icon size={23}/></span><h1 className={layout.heading}>{topic.title}</h1>
        <p className={layout.subtitle}>{topic.lessons.length} modules · {topic.minutes} min of self-guided practice</p></header>
      <div className={styles.lessonList}>{topic.lessons.map(([title, instruction], index) =>
        <Disclosure key={title} title={title} defaultOpen={index === 0}><p>{instruction}</p></Disclosure>)}</div>
      <Link className={styles.textAction} href={base + "?" + new URLSearchParams({view:"practice-room",...(livePracticeTopic ? {topic:livePracticeTopic} : {})})}>Enter the practice room <ArrowRight size={16}/></Link>
    </section>;
  }
  return <section className={layout.page}>
    <header><h1 className={layout.heading}>My Training</h1><p className={layout.subtitle}>Choose a practice guide or continue your assigned learning.</p></header>
    {assignedLessons}
    <div className={styles.library}>{library.map(({ key, title, minutes, icon: Icon, lessons }) =>
      <Link key={key} className={styles.libraryCard} href={page + "&topic=" + key}>
        {key === "aira" || key === "nidus" ? <span className={styles.wordmark} aria-hidden="true"><b>{key === "aira" ? "AIRA" : "NIDUS"}</b><small>{key === "aira" ? "Startup Skool" : "Academy"}</small></span> :
          <span className={styles.topicIcon}><Icon size={24} aria-hidden="true"/></span>}
        <span><strong>{title}</strong><small>{lessons.length} modules · {minutes} min</small></span><ChevronRight size={17} aria-hidden="true"/>
      </Link>)}</div>
    {children}
  </section>;
}

export async function OverviewTraining({ base, query, context, userId }: OverviewPageProps) {
  const topicKey = typeof query.topic === "string" ? query.topic : undefined;
  const page = base + "?view=training-resources";
  const canLearn = context.navigation.data?.training.own;
  const { page: assigned, enrollments, unavailable } = await readPracticeEnrollments(userId, canLearn);
  const allowed = new Set(enrollments.map(row => practiceTopic(row.opportunityCode)));
  const library = topics.filter(topic => topic.key !== "aira" && topic.key !== "nidus" || allowed.has(topic.key));
  if (topicKey) {
    if (library.some(topic => topic.key === topicKey)) return <TrainingLibrary base={base} topicKey={topicKey} library={library} livePracticeTopic={topicKey === "aira" || topicKey === "nidus" ? topicKey : "communication"}/>;
    return <section className={layout.page}><h1 className={layout.heading}>My Training</h1>
      <Feedback>{unavailable ? "Your learning access could not be checked." : "This guide is unavailable for your current learning path."}</Feedback>
      <Link href={page}>Back to learning</Link></section>;
  }
  const tracks = await Promise.all(enrollments.map(r=>dashboardRead(
    ()=>onboardingService.detail(userId,r.reference,true), "workspace_training")));
  const lessons = tracks.flatMap(track => track.data ? track.data.progress.map(item=>({item,track:track.data!})) : []);
  const approved = lessons.filter(({item})=>item.complete).sort((a,b)=>(b.item.completedAt?.getTime() ?? 0)-(a.item.completedAt?.getTime() ?? 0));
  const recommended = lessons.find(({item})=>item.actionable && !!item.startedAt) ?? lessons.find(({item,track})=>item.actionable && item.id===track.nextRequirement?.id) ?? lessons.find(({item})=>item.actionable);
  const lessonUrl = (reference:string,activity:string) => base+"?"+new URLSearchParams({view:"mission-details",reference,activity});
  const { AdvisorAssignedLessons } = await import("./advisor-training");
  const assignedLessons = await AdvisorAssignedLessons({ userId, base, query });
  return <TrainingLibrary base={base} library={library} assignedLessons={assignedLessons}>
    {!assignedLessons && !enrollments.length && assigned?.status !== "UNAVAILABLE" && context.navigation.status !== "UNAVAILABLE" &&
      <p>No opportunity training has been assigned yet. You can use the general practice guides above.</p>}
    {recommended && <section className={layout.card}><h2>Recommended next lesson</h2><p>{recommended.track.title}</p>
      <Link href={lessonUrl(recommended.track.reference,recommended.item.id)}>{recommended.item.startedAt ? "Resume" : "Start"} {recommended.item.title} <ArrowRight size={15}/></Link></section>}
    {tracks.some(track=>track.status==="UNAVAILABLE") && <Feedback>Some personal learning records are temporarily unavailable.</Feedback>}
    {lessons.length>0 && <section className={layout.card}><h2>Your learning path</h2><div className={styles.choices}>{lessons.map(({track,item})=>
       <Link key={item.id} href={lessonUrl(track.reference,item.id)}><span>{item.title}<small> · {item.contentType ?? item.phase} · {item.complete ? "Completed" : item.status==="SUBMITTED" ? "Awaiting review" : item.actionable ? "Available" : "Locked"}</small></span><ChevronRight size={16}/></Link>)}</div></section>}
    {approved.length>0 && <section className={layout.card}><h2>Learning history</h2><ul>{approved.slice(0,10).map(({track,item})=><li key={item.id}>
      <Link href={lessonUrl(track.reference,item.id)}>{item.title}</Link>{item.completedAt && <> · {item.completedAt.toISOString().slice(0,10)}</>}</li>)}</ul></section>}
    {assigned && (assigned.status === "UNAVAILABLE" ? <Feedback>Assigned training could not be loaded. <Link href={page}>Try again</Link></Feedback> :
      !!assigned.data?.records.length && <section className={layout.card}><h2>Assigned training</h2>
        <div className={styles.choices}>{assigned.data.records.map(row =>
          <Link key={row.reference} href={base + "?view=my-onboarding&reference=" + encodeURIComponent(row.reference)}><BookOpen size={17}/>{row.title}<ArrowRight size={15}/></Link>)}</div>
        {assigned.data.nextCursor && <Link href={base + "?view=my-onboarding&section=records"}>All assigned training</Link>}</section>)}
  </TrainingLibrary>;
}
