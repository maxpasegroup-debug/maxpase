import { ChevronRight, Flag, LockKeyhole } from "lucide-react";
import { opportunities, resources } from "@demo/catalog";
import { derive, type DemoState } from "@demo/engine";
import { UpcomingSessions } from "./level-live-sessions";
import { JobLevelsHome, JobSections } from "./job-levels-home";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import { LevelSummary, type LevelStep } from "./level-summary";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import { JourneyMonthlyPlan } from "./journey-monthly-plan";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { Progress } from "@client/components/ui/primitives";
import { Back, dest, levelUrl, missionUrl, MissionDetail, money, Status, type JourneyData, type Level, type Mission } from "./demo-mission-detail";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import d from "@client/app/app/nicejobs/demo-level.module.css";
import sidebar from "@client/app/app/nicejobs/journey-sidebar.module.css";

type DemoPageProps = {
  base: string; view: string; query: Record<string, string | string[] | undefined>; state: DemoState; revision: number;
};
type JourneyProps = { base: string; data: JourneyData };
const singular = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined;

function MilestoneNext({ data }: { data: JourneyData }) {
  if (data.currentLevel === 1) return <>Finish the required orientation lessons to open AIRA Startup Skool.</>;
  if (data.currentLevel === 2) {
    if (!data.remainingToUnlock) return <>The three AIRA admissions are verified. Complete the remaining required readiness tasks to open Nidus Academy.</>;
    return <>Complete required AIRA readiness and reach three verified eligible AIRA admissions. {data.remainingToUnlock} more {data.remainingToUnlock === 1 ? "admission is" : "admissions are"} needed.</>;
  }
  const nidus = data.levels.find(level => level.opportunityId === "nidus");
  return nidus?.status === "Available" ? <>Start the Defence Career Mentor lessons and practise answering questions about Nidus Academy.</>
    : <>AIRA and Nidus remain available across monthly earning cycles.</>;
}
function SidePanel({ base, data, level, showProgress = true }: JourneyProps & { level: Level; showProgress?: boolean }) {
  const active = data.monthly;
  return <aside className={s.stack}>
    {showProgress && <section className={s.panel}><h2 className={s.withIcon}><Flag size={18}/> Level progress</h2>
      <Progress size="sm" showValueLabel value={level.progress} aria-label="Required level progress"/>
      <small className={s.note}>Counts required lessons and practice tasks in this level.</small></section>}
    <JourneyMonthlyPlan base={base} target={money.format(active.target)} earnings={money.format(active.earned)} admissions={active.verifiedAdmissions}/>
    <section className={sidebar.card}><h2><Flag size={17} aria-hidden="true"/>Next milestone</h2><p className={sidebar.note}><MilestoneNext data={data}/></p></section>
  </aside>;
}
function Journey({ base, data, trail }: JourneyProps & { trail:boolean }) {
  const levels = opportunities.flatMap(job => {
    const record = data.levels.find(level => level.id === job.levelId);
    if (!record || record.status === "Coming Soon") return [];
    return [{ jobKey:job.code, id:record.id, name:job.role, role:job.role, status:record.status, description:record.about } satisfies ParticipantLevel];
  });
  const active = levels.find(level => level.status === "Active") ?? levels.find(level => level.status === "Available") ?? levels[0];
  return <JobLevelsHome base={base} levels={levels} active={active} error={false} trail={trail}/>;
}
function MissionRow({ base, mission }: { base: string; mission: Mission }) {
  return <li><Link href={missionUrl(base, mission.id)} prefetch={false}>
    <span><strong>{mission.title}</strong><small>{mission.category} · {mission.minutes} min · {mission.required ? "Required" : "Optional"}</small></span>
    <Status value={mission.status}/><ChevronRight size={16}/></Link></li>;
}
function MissionRowList({base,rows}:{base:string;rows:Mission[]}) {
  return <ol className={d.rows}>{rows.map(mission=><MissionRow key={mission.id} base={base} mission={mission}/>)}</ol>;
}
function LevelDetail({ base, data, level }: JourneyProps & { level: Level }) {
  const job = opportunities.find(item => item.levelId === level.id);
  const lessons = data.missions.filter(m => m.levelId === level.id);
  const unlocked = level.status !== "Locked" && level.status !== "Coming Soon";
  const lesson = lessons.find(m => m.status === "In Progress") ?? lessons.find(m => m.status === "Available");
  const firstTask = lesson?.tasks.find(task => task.status === "In Progress" || task.status === "Available");
  const previous = data.levels[data.levels.indexOf(level) - 1];
  const nextChapter = data.levels.slice(data.levels.indexOf(level) + 1).find(item => item.status === "Active" || item.status === "Available");
  let step: LevelStep = { href: dest(base, "journey-map"), label: "View journey map", description: "Choose an available level to continue." };
  if (level.status === "Locked" && previous) {
    step = { href: levelUrl(base, previous.id), label: "View prerequisite level", description: "Complete " + previous.title + " to unlock this level." };
  } else if (level.status === "Completed" && nextChapter) {
    step = { href: levelUrl(base, nextChapter.id), label: "Continue to next level", description: nextChapter.title };
  } else if (lesson && firstTask) {
    step = { href: missionUrl(base, lesson.id, firstTask.id), label: lesson.status === "In Progress" || lessons.some(item => item.status === "Completed") ? "Continue lesson" : "Start lessons", description: lesson.title };
  } else if (job && lessons.length) {
    step = { href: levelUrl(base, level.id, { tool: "lessons" }), label: "Review lessons", description: "Revisit your training for " + job.role + "." };
  }
  return <div className={s.page + " " + u.page}>
    <Back href={dest(base, "journey-map")}>Your Levels</Back>
    <LevelSummary number={job ? opportunities.indexOf(job) + 1 : level.number} title={job?.role ?? level.title} status={level.status} role={level.role} step={step}
      progress={level.status === "Coming Soon" || level.status === "Locked" ? undefined : level.progress}/>
    {job && level.status !== "Coming Soon" && <JobSections base={base}
      level={{ id: level.id, jobKey: job.code, name: job.role, role: job.role, description: level.about, status: level.status }}/>}
    {level.status === "Coming Soon" ? <section className={d.mystery}>
      <span className={d.mysteryIcon}><LockKeyhole size={24}/></span><h2>Opportunity under wraps</h2><p>{level.teaser}</p>
    </section> : <div className={s.split}><div className={s.stack}>
      <section id="job-details" className={s.panel}><h2>{job ? "Job details" : "About this level"}</h2>{job && <p>{job.title} · {job.role}</p>}<p>{level.about}</p>
        {job && level.status !== "Locked" && <Disclosure title="Responsibilities and earnings">
          <ul className={d.instructions}>{job.responsibilities.map(item => <li key={item}>{item}</li>)}</ul>
        </Disclosure>}
        {!job && <><h3>Learning objectives</h3><ul className={d.objectives}>{level.objectives.map(item => <li key={item}>{item}</li>)}</ul></>}
        {level.status === "Locked" && <Feedback><MilestoneNext data={data}/></Feedback>}</section>
      {!job && <section className={s.panel} id="job-lessons"><h2>Orientation lessons</h2>
        {unlocked ? <MissionRowList base={base} rows={lessons}/> : <p>Complete the unlock requirements to start these lessons.</p>}
      </section>}
    </div><SidePanel base={base} data={data} level={level} showProgress={false}/></div>}
  </div>;
}

export function DemoJourney({ base, state, query, view, revision }: DemoPageProps) {
  const data = derive(state);
  const map = <Journey data={data} base={base} trail={query.layout === "trail"}/>;
  if (view === "journey-map") return map;
  const job = opportunities.find(item => item.code === query.job);
  if (query.job && !job) return map;
  const levelId = job?.levelId ?? singular(query.level);
  const tab = query.tool ?? view;
  if (tab === "lessons" || tab === "live-sessions") {
    const selected = opportunities.find(item => item.levelId === levelId);
    const level = data.levels.find(item => item.id === levelId);
    if (!selected || !level) return map;
    if (level.status === "Locked" || level.status === "Coming Soon")
      return <section className={s.page}><Back href={levelUrl(base, level.id)}>View requirements</Back>
        <Feedback>Unlock this level to use its tools.</Feedback></section>;
    return <section className={s.page}>
      <JobSections base={base} activeTool={tab}
        level={{ id: level.id, jobKey: selected.code, name: selected.role, role: selected.role, description: level.about, status: level.status }}/>
      {tab === "live-sessions" ? <UpcomingSessions title={selected.role} sessions={[]}/> :
        <section className={s.panel} id="job-lessons"><h1>Lessons</h1>
          <MissionRowList base={base} rows={data.missions.filter(m => m.levelId === level.id)}/>
        </section>}
    </section>;
  }
  const withinLevel = data.missions.filter(m => !levelId || m.levelId === levelId);
  const missionId = singular(query.mission);
  const taskId = singular(query.task);
  if (missionId || taskId || query.scenario) {
    const mission = withinLevel.find(m => missionId ? m.id === missionId :
      m.tasks.some(t => taskId ? t.id === taskId : t.practiceId === query.scenario));
    if (!mission) return map;
    const task = taskId ?? (query.scenario ? mission.tasks.find(t => t.practiceId === query.scenario)?.id : undefined);
    return <MissionDetail data={data} base={base} mission={mission} taskId={task} revision={revision}
      response={task ? state.taskProgress[task]?.answer : undefined}/>;
  }
  const resourceId = singular(query.resource);
  if (resourceId) {
    const resource = resources.find(row => row.id === resourceId);
    const allowed = withinLevel.filter(m => m.status !== "Locked" && m.resourceIds.includes(resourceId));
    const owner = levelId ?? allowed[0]?.levelId;
    const level = data.levels.find(l => l.id === owner);
    if (!level || !resource || !allowed.length || level.status === "Locked" || level.status === "Coming Soon") {
      return <section className={s.page}><Back href={levelId ? levelUrl(base, levelId) : dest(base, "journey-map")}>Back to levels</Back>
        <Feedback>This resource is unavailable for this level.</Feedback></section>;
    }
    return <div className={s.page + " " + u.page}>
      <Back href={missionUrl(base, allowed[0].id)}>{allowed[0].title}</Back>
      <section className={s.panel}><h1>{resource.title}</h1>{resource.body.map(line => <p key={line}>{line}</p>)}</section>
      <section className={s.panel}><h2>Related lessons and tasks</h2>
        <MissionRowList base={base} rows={allowed.filter(m => m.levelId === level.id)}/></section></div>;
  }
  const level = data.levels.find(l => l.id === levelId);
  return level ? <LevelDetail base={base} data={data} level={level}/> : map;
}
