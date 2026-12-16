import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, LockKeyhole } from "lucide-react";
import { demoAgreementForTask } from "@demo/agreements";
import { demoQuizPolicy, opportunities, practiceScenarios, quizzes, resources } from "@demo/catalog";
import type { DemoCommand, derive } from "@demo/engine";
import { demoCommandAction } from "@server/view-actions/ssr-function";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { LinkButton } from "@client/components/ui/link-button";
import { Link } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Checkbox, Chip, Progress } from "@client/components/ui/primitives";
import { OverviewPractice } from "@client/app/app/nicejobs/overview-opportunity-practice";
import { RecordedLesson } from "@client/app/app/nicejobs/recorded-lesson";
import { MissionActivity } from "./mission-activity";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import d from "@client/app/app/nicejobs/demo-level.module.css";

export type JourneyData = ReturnType<typeof derive>;
export type Mission = JourneyData["missions"][number];
type Task = Mission["tasks"][number];
export type Level = JourneyData["levels"][number];
export const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export function dest(base: string, view: string, extra: Record<string, string> = {}) {
  return base + "?" + new URLSearchParams({ view, ...extra }).toString();
}
export function levelUrl(base: string, id: string) { return dest(base, "level-details", { level: id }); }
export function missionUrl(base: string, mission: string, task?: string) {
  return dest(base, "mission-details", task ? { mission, task } : { mission });
}
export function Back({ href, children }: { href: string; children: string }) {
  return <Link href={href} prefetch={false} className={s.back}><ArrowLeft size={15}/>{children}</Link>;
}
export function Status({ value }: { value: string }) {
  return <Chip as="span" variant="flat" size="sm" className={d.status} data-status={value}>{value}</Chip>;
}
function Instructions({ steps }: { steps: readonly string[] }) {
  return <ol className={d.instructions}>{steps.map(step => <li key={step}>{step}</li>)}</ol>;
}
function ResourceList({ ids }: { ids: readonly string[] }) {
  return <>{resources.filter(resource => ids.includes(resource.id)).map(item =>
    <Disclosure key={item.id} title={item.title}>{item.body.map(p => <p key={p}>{p}</p>)}</Disclosure>)}</>;
}
export function TaskForm({ task, revision, returnTo, monthlyTarget }: { task: Task; revision: number; returnTo: string; monthlyTarget?: number }) {
  const quiz = task.quizId && quizzes.find(item => item.id === task.quizId);
  if (quiz && (task.quizAttempts ?? 0)>=demoQuizPolicy.maxAttempts) return <Feedback>All {demoQuizPolicy.maxAttempts} attempts have been used. Review the learning resources and discuss this question with your mentor.</Feedback>;
  const command: DemoCommand = { type: "complete-task", taskId: task.id };
  return <Form action={demoCommandAction} className={d.form}>
    <HiddenField name="command" value={JSON.stringify(command)}/>
    <HiddenField name="revision" value={revision}/>
    <HiddenField name="returnTo" value={returnTo}/>
    {quiz && !!task.quizAttempts && <Feedback>Review the lesson and try again. Attempt {task.quizAttempts} of {demoQuizPolicy.maxAttempts} did not pass.</Feedback>}
    {task.type === "watch-video" && <ChoiceField name="introductionCheck" required label="When does an admission count toward earnings?" placeholder="Choose an answer" options={[
      {label:"When an enquiry is recorded",value:"enquiry"},{label:"When it is verified and eligible",value:"verified"},{label:"When counselling is scheduled",value:"scheduled"}
    ]}/>}
    {quiz && <ChoiceField required name="answer" label={quiz.question} placeholder="Choose your answer"
      options={quiz.options.map((label, i) => ({ label, value: String(i) }))}/>}
    {task.type === "accept-agreement" && <HiddenField name="agreementVersion" value={demoAgreementForTask(task.id)?.version ?? ""}/>}
    {task.type === "accept-agreement" && <Checkbox name="answer" value="accept" isRequired>I accept this opportunity’s demo assignment terms.</Checkbox>}
    {monthlyTarget !== undefined && <TextField key={monthlyTarget} name="target" type="number" label="Monthly target in rupees" min={1}
      max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={monthlyTarget} isRequired/>}
    {(task.type === "submit-activity" || task.type === "practice-ai") && <TextAreaField name="answer" label={task.type === "practice-ai" ? "What would you say on your next call?" : "Your activity notes"}
      defaultValue={task.draft} description="Use fictional details. Write at least 12 characters." minLength={12} maxLength={1500} isRequired/>}
    <SubmitButton className={s.primary} color="primary">{task.primaryAction}</SubmitButton>
    {monthlyTarget === undefined && (task.type === "submit-activity" || task.type === "practice-ai") &&
      <SubmitButton name="intent" value="save-draft" formNoValidate variant="light">Save draft</SubmitButton>}
  </Form>;
}
function StartTask({ task, revision, returnTo }: { task: Task; revision: number; returnTo: string }) {
  const command: DemoCommand = { type: "start-task", taskId: task.id };
  return <Form action={demoCommandAction}><HiddenField name="command" value={JSON.stringify(command)}/>
    <HiddenField name="revision" value={revision}/><HiddenField name="returnTo" value={returnTo}/>
    <SubmitButton className={s.primary}>Start task</SubmitButton></Form>;
}
export function PracticeSession({ mission, task, revision, returnTo }: { mission: Mission; task: Task; revision: number; returnTo: string }) {
  const scenario = practiceScenarios.find(row => row.id === task.practiceId);
  if (!scenario) return null;
  return <OverviewPractice key={scenario.id} conversation={scenario.turns} introduction={scenario.title}
    completion={task.status === "Completed" ? <Feedback tone="success">Practice recorded.</Feedback>
      : task.status === "Locked" ? <p>Complete the mission prerequisites to record this rehearsal.</p>
      : <div className={d.practiceSave}><h3>{mission.title}</h3><TaskForm task={task} revision={revision} returnTo={returnTo}/></div>}/>;
}
function TaskWork({ task, mission, level, base, revision, data, response }: { task: Task; mission: Mission; level: Level; base: string; revision: number; data: JourneyData; response?: string }) {
  const url = missionUrl(base, mission.id, task.id);
  if (task.status === "Locked") {
    const blocker = mission.prerequisites.map(id => data.missions.find(m => m.id === id)).find(m => m && m.status !== "Completed");
    const preceding = mission.tasks.slice(0, mission.tasks.findIndex(t => t.id === task.id)).find(t => t.status !== "Completed");
    return <Feedback>{level.status === "Locked" ? <Link href={levelUrl(base, level.id)}>Review the level unlock requirements</Link>
      : blocker ? <>Complete <Link href={missionUrl(base, blocker.id)}>{blocker.title}</Link> to continue.</>
      : preceding ? <>Complete <Link href={missionUrl(base, mission.id, preceding.id)}>{preceding.title}</Link> first.</>
      : "Complete the preceding readiness requirements to begin."}</Feedback>;
  }
  if (task.status === "Completed") {
    const quiz = quizzes.find(q => q.id === task.quizId);
    const next = mission.tasks.find(t => t.status === "Available" || t.status === "In Progress");
    return <><div className={d.complete}><CheckCircle2 size={17}/>Completed{task.completedAt && " · " + dates.format(new Date(task.completedAt))}</div>
      {quiz && <p>{quiz.explanation}</p>}
      {(task.type === "submit-activity" || task.type === "practice-ai") && response && <><h3>Your response</h3><p>{response}</p></>}
      {next ? <Link className={s.textLink} href={missionUrl(base, mission.id, next.id)}>Continue to {next.title} <ArrowRight size={15}/></Link>
        : <Link className={s.textLink} href={levelUrl(base, level.id)}>Return to level missions <ArrowRight size={15}/></Link>}</>;
  }
  if (task.type === "verify-admission" || task.status === "Pending Verification") {
    const count = level.opportunityId === "aira" ? data.airaAdmissions : data.nidusAdmissions;
    return <><p>{count} verified eligible {count === 1 ? "admission" : "admissions"} for {level.title}. The verification register updates this milestone.</p>
      <LinkButton href={dest(base, "admission-tracker")} prefetch={false} className={s.primary}>Open admission tracker</LinkButton></>;
  }
  if (task.status === "Available") return <StartTask task={task} revision={revision} returnTo={url}/>;
  if (task.type === "practice-ai") return <PracticeSession task={task} mission={mission} revision={revision} returnTo={url}/>;
  return <TaskForm key={task.id} task={task} revision={revision} returnTo={url}
    monthlyTarget={task.id === "l1-m03-t1" ? data.monthly.target : undefined}/>;
}
export function MissionDetail({ base, mission, taskId, data, revision, response }: {
  base: string; mission: Mission; taskId?: string; data: JourneyData; revision: number; response?: string;
}) {
  const level = data.levels.find(l => l.id === mission.levelId)!;
  const task = mission.tasks.find(t => t.id === taskId);
  if (taskId && !task) return <section className={s.page + " " + u.page}><h1>Task unavailable</h1><Feedback><Link href={missionUrl(base, mission.id)}>Open its mission</Link> to choose a task.</Feedback></section>;
  const levelTasks=data.missions.filter(m=>m.levelId===mission.levelId).flatMap(m=>m.tasks.filter(t=>t.status!=="Locked").map(t=>({mission:m.id,task:t})));
  const index=task ? levelTasks.findIndex(item=>item.task.id===task.id) : -1;
  const previous=index>0 ? levelTasks[index-1] : null, next=index>=0 ? levelTasks[index+1] : null;
  if (mission.status==="Locked" || task?.status==="Locked") return <section className={s.page + " " + u.page}>
    <Back href={levelUrl(base,level.id)}>{level.title}</Back>
    <header className={u.hero}><Status value="Locked"/><h1>{task?.title ?? mission.title}</h1>
      {!task && <><p>{mission.description}</p><LinkButton className={s.primary} href={levelUrl(base,level.id)}>View level unlock requirements</LinkButton></>}
    </header>
    {task ? <TaskWork task={task} mission={mission} level={level} base={base} data={data} revision={revision}/> : <div className={s.stack}>
      {mission.prerequisites.length > 0 && <section className={s.panel}><h2>Prerequisites</h2><ul className={u.rows}>{mission.prerequisites.map(id => {
        const prerequisite = data.missions.find(item => item.id === id);
        return prerequisite && <li key={id}><Link href={missionUrl(base,id)}><strong>{prerequisite.title}</strong><Status value={prerequisite.status}/></Link></li>;
      })}</ul></section>}
      <section className={s.panel}><h2>Tasks</h2><ul className={u.rows}>{mission.tasks.map(item =>
        <li key={item.id}><Link href={missionUrl(base,mission.id,item.id)}><strong>{item.title}</strong><Status value="Locked"/></Link></li>)}</ul></section>
    </div>}
    </section>;
  const nextTask = mission.tasks.find(item => item.status === "In Progress") ?? mission.tasks.find(item => item.status === "Available");
  const common = <aside className={s.stack}>
    <section className={s.panel}><h2 className={s.withIcon}><BookOpen size={18}/> Learning resources</h2><ResourceList ids={mission.resourceIds}/>
      <Link className={s.textLink} href={dest(base, "training-resources")}>Training library <ArrowRight size={14}/></Link></section>
    <section className={s.panel}><h2>Completion criteria</h2><p>{mission.completionCriteria}</p><h3>Verification</h3><p>{mission.verificationMethod}</p>
      </section>
  </aside>;
  const agreement = task?.type === "accept-agreement" ? level.opportunityId : null;
  return <div className={s.page + " " + u.page}>
      <Back href={task ? missionUrl(base, mission.id) : levelUrl(base, level.id)}>{task ? mission.title : level.title}</Back>
    {!task && <header className={u.hero}><div className={u.meta}>Level {level.number} · {mission.category}<Status value={mission.status}/></div>
      <h1>{mission.title}</h1><p>{mission.description}</p>
      {nextTask && <LinkButton className={s.primary} href={missionUrl(base, mission.id, nextTask.id)}>{nextTask.status === "In Progress" ? "Continue" : "Open"} {nextTask.title}</LinkButton>}</header>}
    {task ? <MissionActivity title={task.title} caption={"Level " + level.number + " · " + mission.category} status={task.status} resources={common} introduction={<><p>{mission.description}</p><div className={d.meta}>
      <span>{mission.required ? "Required mission" : "Optional mission"}</span></div></>}>
      <Instructions steps={task.instructions}/>
      <nav className={s.tabs} aria-label="Task navigation">{previous && <Link href={missionUrl(base,previous.mission,previous.task.id)}>Previous task</Link>}
        {next && <Link href={missionUrl(base,next.mission,next.task.id)}>Next task</Link>}</nav>
      {task.id === "l1-m02-t1" && <Link className={s.textLink} href={dest(base, "worker-profile")}>View Rahul’s profile <ArrowRight size={15}/></Link>}
      {task.id === "l1-m03-t1" && task.status === "Completed" &&
        <Link className={s.textLink} href={dest(base, "worker-profile") + "&section=target#nicejobs-monthly-target"}>Current monthly target · {money.format(data.monthly.target)} <ArrowRight size={15}/></Link>}
      {task.type === "watch-video" && <RecordedLesson src={base + "/demo-media/welcome.mp4"}
        captions={base + "/demo-media/welcome.vtt"} title="NICEJOBS participant orientation"
        completion={task.status !== "Completed" && <TaskForm task={task} revision={revision} returnTo={missionUrl(base, mission.id, task.id)}/>}/>}
      {task.type === "read-content" && <div className={d.reading}>{resources.filter(r => mission.resourceIds.includes(r.id)).map(r =>
        <section key={r.id}><h3>{r.title}</h3>{r.body.map(p => <p key={p}>{p}</p>)}</section>)}</div>}
      {agreement && <AssignmentTerms opportunityId={agreement}/>}
      {(task.type !== "watch-video" || task.status === "Completed") &&
        <TaskWork task={task} mission={mission} level={level} base={base} data={data} revision={revision} response={response}/>}
    </MissionActivity> : <div className={s.split}><section className={s.panel}>
      <div className={d.meta}><span>{mission.minutes} min</span><span>{mission.required ? "Required" : "Optional"}</span></div>
      <Progress size="sm" aria-label="Mission progress" value={mission.progress} showValueLabel/>
      <h2>Instructions</h2><Instructions steps={mission.instructions}/>
      {mission.prerequisites.length > 0 && <div><h3>Prerequisites</h3><ul className={d.dependencies}>{mission.prerequisites.map(id => {
        const pre = data.missions.find(m => m.id === id);
        return pre && <li key={id}><Link href={missionUrl(base, id)}>{pre.title}</Link><Status value={pre.status}/></li>;
      })}</ul></div>}
      <h2>Tasks</h2><ol className={d.rows}>{mission.tasks.map(t =>
        <li key={t.id}><Link href={missionUrl(base, mission.id, t.id)} prefetch={false}>
          <span><strong>{t.title}</strong><small>{t.type === "practice-ai" ? "Conversation practice" : t.type.replaceAll("-", " ")}</small></span>
          <Status value={t.status}/>{t.status === "Locked" ? <LockKeyhole size={15}/> : <ArrowRight size={16}/>}</Link></li>)}</ol>
      {mission.completedAt && <p>Completed {dates.format(new Date(mission.completedAt))}</p>}
    </section>{common}</div>}
  </div>;
}
export function AssignmentTerms({ opportunityId }: { opportunityId: string }) {
  const opportunity = opportunities.find(item => item.id === opportunityId);
  return opportunity && <div className={d.reading}><h3>Demo assignment terms</h3><ul className={d.instructions}>
    {opportunity.assignmentTerms.map(term => <li key={term}>{term}</li>)}</ul></div>;
}
