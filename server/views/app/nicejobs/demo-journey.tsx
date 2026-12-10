import { recommendedMission } from "@demo/participant-activity";
import { ArrowRight, BookOpen, ChevronRight, Flag, GraduationCap, Headphones, LockKeyhole, Mountain, Target } from "lucide-react";
import { opportunities, participant, practiceScenarios, resources, trainingModules } from "@demo/catalog";
import { derive, type DemoState } from "@demo/engine";
import { JourneyMapView } from "@client/app/app/nicejobs/journey-map-view";
import { MissionList, type MissionSummary } from "@client/app/app/nicejobs/overview-journey-missions";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { LinkButton } from "@client/components/ui/link-button";
import { Link } from "@client/components/ui/navigation";
import { Progress } from "@client/components/ui/primitives";
import { AssignmentTerms, Back, dest, levelUrl, missionUrl, MissionDetail, money, PracticeSession, Status, type JourneyData, type Level, type Mission } from "./demo-mission-detail";
import { TrainingLibrary } from "./overview-opportunity-training";
import { AssignmentCard, OpportunityCard } from "./overview-opportunity";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import d from "@client/app/app/nicejobs/demo-level.module.css";

type DemoPageProps = {
  base: string; view: string; query: Record<string, string | string[] | undefined>; state: DemoState; revision: number;
};
type JourneyProps = { base: string; data: JourneyData };
const singular = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined;

function MilestoneNext({ data }: { data: JourneyData }) {
  if (data.currentLevel === 1) return <>Finish the required orientation missions to open AIRA Startup Skool.</>;
  if (data.currentLevel === 2) {
    if (!data.remainingToUnlock) return <>The three AIRA admissions are verified. Complete the remaining required readiness tasks to open Nidus Academy.</>;
    return <>Complete required AIRA readiness and reach three verified eligible AIRA admissions. {data.remainingToUnlock} more {data.remainingToUnlock === 1 ? "admission is" : "admissions are"} needed.</>;
  }
  const nidus = data.levels.find(level => level.opportunityId === "nidus");
  return nidus?.status === "Available" ? <>Complete Nidus readiness and accept the assignment to work with both opportunities.</>
    : <>AIRA and Nidus remain available across monthly earning cycles.</>;
}
function SidePanel({ base, data, level }: JourneyProps & { level: Level }) {
  const active = data.monthly;
  return <aside className={s.stack}>
    <section className={s.panel}><h2 className={s.withIcon}><Flag size={18}/> Level progress</h2>
      <Progress size="sm" showValueLabel value={level.progress} aria-label="Required mission progress"/>
      <small className={s.note}>Counts required missions in this level.</small></section>
    <section className={s.panel}><h2 className={s.withIcon}><Target size={18}/> Monthly plan</h2>
      <dl className={d.metrics}><div><dt>Monthly target</dt><dd>{money.format(active.target)}</dd></div>
        <div><dt>Verified earnings</dt><dd>{money.format(active.earned)}</dd></div><div><dt>Verified admissions</dt><dd>{active.verifiedAdmissions}</dd></div></dl>
      <Link className={s.textLink} href={dest(base, "earnings-overview")}>View earnings <ArrowRight size={14}/></Link></section>
    <section className={s.panel}><h2>Next milestone</h2><p><MilestoneNext data={data}/></p>
      <Link className={s.textLink} href={dest(base, "practice-room")}><Headphones size={15}/> Open conversation practice</Link></section>
  </aside>;
}
function Journey({ base, data }: JourneyProps) {
  const current = data.currentLevel - 1;
  const next = recommendedMission(data);
  const task = next?.tasks.find(t => t.status === "In Progress" || t.status === "Available");
  const flagStates = { Completed: "completed", Active: "active", Available: "available", Locked: "locked", "Coming Soon": "locked" } as const;
  const rows = data.levels.map(level => ({ name: level.title, role: level.role || "Future chapter", state: level.status, progress: level.progress, visualState: flagStates[level.status],
    link: levelUrl(base, level.id), openOnSelect: true, action: level.status === "Coming Soon" ? "Preview chapter" : "Open level" }));
  return <div className={s.page}><header className={s.heading}><h1>My Opportunity Journey</h1>
    <p>Select a flag to open its missions and explore the next opportunity.</p></header>
    <nav className={s.tabs} aria-label="Journey actions">{next && <LinkButton color="primary" href={missionUrl(base,next.id,task?.id)}>Continue journey</LinkButton>}
    <Link href={dest(base,"missions")}>My missions</Link><Link href={dest(base,"home")}>Back to Today</Link></nav>
    <div className={s.split}><JourneyMapView current={current} milestones={rows}/><SidePanel base={base} data={data} level={data.levels[current]}/></div></div>;
}
function MissionRow({ base, mission }: { base: string; mission: Mission }) {
  return <li><Link href={missionUrl(base, mission.id)} prefetch={false}>
    <span><strong>{mission.title}</strong><small>{mission.category} · {mission.minutes} min · {mission.required ? "Required" : "Optional"}</small></span>
    <Status value={mission.status}/><ChevronRight size={16}/></Link></li>;
}
function MissionRowList({base,rows}:{base:string;rows:Mission[]}) {
  return <ol className={d.rows}>{rows.map(mission=><MissionRow key={mission.id} base={base} mission={mission}/>)}</ol>;
}
function TaskGroups({ base, missions }: { base: string; missions: Mission[] }) {
  const jobTypes = ["submit-activity", "record-enquiry", "track-application"];
  const rows = missions.flatMap(mission => mission.tasks.filter(task => jobTypes.includes(task.type)).map(task => ({ mission, task })));
  if (!rows.length) return null;
  const statuses = ["Available", "In Progress", "Pending Verification", "Completed", "Locked"] as const;
  return <section className={s.panel} id="level-small-jobs"><h2>Practical training</h2><p>Complete small jobs using the sample learners in this demo.</p>{statuses.map(status => {
    const matches = rows.filter(row => row.task.status === status);
    if (!matches.length) return null;
    return <Disclosure key={status} defaultOpen={status === "Available" || status === "In Progress"} title={status + " (" + matches.length + ")"}>
      <ul className={d.rows}>{matches.map(({ mission, task }) => <li key={task.id}><Link prefetch={false} href={missionUrl(base, mission.id, task.id)}>
        <span><strong>{task.title}</strong><small>{mission.title}</small></span><ChevronRight size={15}/></Link></li>)}</ul>
    </Disclosure>;
  })}</section>;
}
function LevelDetail({ base, data, level, filter }: JourneyProps & { level: Level; filter?: string }) {
  const missions = data.missions.filter(m => m.levelId === level.id);
  const tabs = [
    { key: "all", name: "All", rows: missions },
    { key: "open", name: "Open", rows: missions.filter(m => !["Completed", "Locked"].includes(m.status)) },
    { key: "completed", name: "Completed", rows: missions.filter(m => m.status === "Completed") },
    { key: "locked", name: "Locked", rows: missions.filter(m => m.status === "Locked") }
  ];
  const selected = tabs.find(t => t.key === filter) ?? tabs[0];
  const admissionTasks = missions.flatMap(m => m.tasks.filter(t => t.type === "verify-admission").map(task => ({ mission: m, task })));
  const ids = new Set(missions.flatMap(m => m.resourceIds));
  return <div className={s.page}>
    <header className={s.heading}><Back href={dest(base, "journey-map")}>My Journey</Back>
      <div className={d.meta}><span className={d.caption}>Level {level.number}</span><Status value={level.status}/></div>
      <h1>{level.title}</h1>{level.role && <p>{level.role}</p>}</header>
    {level.status === "Coming Soon" ? <section className={d.mystery}>
      <span className={d.mysteryIcon}><LockKeyhole size={24}/></span><h2>Opportunity under wraps</h2><p>{level.teaser}</p>
    </section> : <div className={s.split}><div className={s.stack}>
      {level.opportunityId && <TaskGroups base={base} missions={missions}/>}
      <section className={s.panel}><h2>About this level</h2><p>{level.about}</p>
        <h3>Mission objectives</h3><ul className={d.objectives}>{level.objectives.map(item => <li key={item}>{item}</li>)}</ul>
        {level.status === "Locked" && <Feedback><MilestoneNext data={data}/></Feedback>}</section>
      <section className={s.panel}><h2>Level missions</h2>
        <nav className={s.tabs} aria-label="Filter level missions">{tabs.map(t => <LinkButton size="sm" key={t.key}
          href={levelUrl(base, level.id) + "&filter=" + t.key} prefetch={false} aria-current={selected.key === t.key ? "page" : undefined}>
          {t.name} ({t.rows.length})</LinkButton>)}</nav>
        <ol className={d.rows}>{selected.rows.map(m => <MissionRow key={m.id} base={base} mission={m}/>)}</ol>
        {!selected.rows.length && <p>No missions in this group.</p>}</section>
      {admissionTasks.length > 0 && <section className={s.panel}><h2>Admission milestones</h2>
        <p>{level.opportunityId === "aira" ? data.airaAdmissions : data.nidusAdmissions} verified for this opportunity across all cycles.</p>
        <ul className={d.rows}>{admissionTasks.map(({ mission, task }) => <li key={task.id}>
          <Link href={missionUrl(base, mission.id, task.id)}><span><strong>{mission.title}</strong></span><Status value={task.status}/><ChevronRight size={15}/></Link></li>)}</ul></section>}
      <section className={s.panel}><h2>Training resources</h2>{resources.filter(r => ids.has(r.id)).map(r =>
        <Link key={r.id} className={s.resource} href={dest(base, "training-resources", { topic: r.topic, resource: r.id })}><BookOpen size={16}/>{r.title}<ArrowRight size={14}/></Link>)}</section>
    </div><SidePanel base={base} data={data} level={level}/></div>}
  </div>;
}
function Training({ base, topic, resource, data }: JourneyProps & { topic?: string; resource?: string }) {
  const accessibleResources = new Set(data.missions.filter(m=>m.status!=="Locked").flatMap(m=>m.resourceIds));
  const selected = resources.find(row => row.id === resource);
  const trainingMissions = data.missions.filter(m=>trainingModules.some(t=>t.missionId===m.id));
  const recommended = trainingMissions.find(m=>m.status==="In Progress") ?? trainingMissions.find(m=>m.status==="Available");
  if (selected && !accessibleResources.has(selected.id)) return <Feedback>This resource opens with its assigned mission. <Link href={dest(base,"journey-map")}>View level requirements</Link></Feedback>;
  if (selected) return <div className={s.page}><header className={s.heading}><Back href={dest(base, "training-resources", { topic: selected.topic })}>Training &amp; Resources</Back>
    <h1>{selected.title}</h1></header><section className={s.panel}>{selected.body.map(p => <p key={p}>{p}</p>)}</section>
    <section className={s.panel}><h2>Related missions</h2><ol className={d.rows}>{data.missions.filter(m => m.resourceIds.includes(selected.id)).map(m =>
      <MissionRow key={m.id} base={base} mission={m}/>)}</ol></section></div>;
  const library = [
    { key: "basics", title: "Orientation & earning model", icon: Flag },
    { key: "aira", title: "AIRA Startup Skool", icon: GraduationCap },
    { key: "nidus", title: "Nidus Academy", icon: Mountain },
    { key: "communication", title: "Communication & counselling", icon: Headphones },
    { key: "outreach", title: "Learner outreach & verification", icon: BookOpen }
  ].map(item => {
    const lessons = resources.filter(r => r.topic === item.key && accessibleResources.has(r.id));
    const minutes = trainingModules.filter(m => m.resourceIds.some(id => lessons.some(r => r.id === id))).reduce((total, m) => total + m.minutes, 0);
    return { ...item, lessons: lessons.map(r => [r.title, r.body.join(" ")]), minutes: minutes || lessons.length * 3 };
  });
  return <TrainingLibrary base={base} topicKey={topic} library={library}
    recommendation={<section className={s.panel}><h2>Practical training</h2><ol className={d.rows}>
      {data.levels.filter(level => level.opportunityId).map(level => <li key={level.id}>
        <Link href={levelUrl(base, level.id) + "#level-small-jobs"}><span><strong>{level.title}</strong><small>{level.role}</small></span>
          <Status value={level.status}/><ChevronRight size={16}/></Link></li>)}
    </ol></section>}>
    {recommended && <section className={s.panel}><h2>Recommended next lesson</h2><MissionRowList base={base} rows={[recommended]}/></section>}
    <section className={s.panel}><h2>Learning history</h2>{trainingMissions.some(m=>m.completedAt) ? <MissionRowList base={base} rows={trainingMissions.filter(m=>m.completedAt).sort((a,b)=>(b.completedAt ?? "").localeCompare(a.completedAt ?? ""))}/>
      : <p>Completed lessons and assessments will appear here.</p>}</section>
    <section className={s.panel}><h2>My training modules</h2><ol className={d.rows}>{trainingModules.map(module => {
      const mission = data.missions.find(m => m.id === module.missionId);
      return mission && <MissionRow key={module.id} base={base} mission={mission}/>;
    })}</ol></section>
  </TrainingLibrary>;
}
function Practice({ base, scenario, data, revision }: JourneyProps & { scenario?: string; revision: number }) {
  const all = data.missions.flatMap(mission => mission.tasks.filter(t => t.type === "practice-ai")
    .map(task => ({ mission, task, script: practiceScenarios.find(item => item.id === task.practiceId) })));
  const picked = all.find(x => x.script?.id === scenario) ?? all.find(x => x.task.status !== "Locked") ?? all[0];
  return <div className={s.page}><header className={s.heading}><h1>Conversation practice</h1><p>Practise answering learner questions and compare your responses with the sample answers.</p></header>
    <nav className={s.tabs} aria-label="Practice scenario">{all.map(row => row.script &&
      <LinkButton key={row.task.id} size="sm" href={dest(base, "practice-room", { scenario: row.script.id })} prefetch={false}
        aria-current={row.task.id === picked?.task.id ? "page" : undefined}>{row.script.title}</LinkButton>)}</nav>
    {picked?.task.status === "Locked" ? <Feedback>Complete the prerequisites before starting this practice. <Link href={missionUrl(base,picked.mission.id,picked.task.id)}>View requirements</Link></Feedback> : picked?.script && <><PracticeSession task={picked.task} mission={picked.mission} revision={revision}
      returnTo={dest(base, "practice-room", { scenario: picked.script.id })}/>
      <Link className={s.textLink} href={missionUrl(base, picked.mission.id)}>Review mission <ArrowRight size={15}/></Link></>}
  </div>;
}
function Opportunity({ base, data, levelId, agreement, assignments }: JourneyProps & { levelId?: string; agreement: boolean; assignments: DemoPageProps["state"]["assignments"] }) {
  const opportunity = opportunities.find(o => o.levelId === levelId) ?? opportunities.find(o => data.levels.find(l => l.id === o.levelId)?.number === data.currentLevel) ?? opportunities[0];
  const level = data.levels.find(l => l.id === opportunity.levelId)!;
  const mission = data.missions.find(m => m.levelId === level.id && m.tasks.some(t => t.type === "accept-agreement"))!;
  const task = mission.tasks.find(t => t.type === "accept-agreement")!;
  const view = agreement ? "opportunity-agreement" : "opportunity-details";
  const accepted = assignments.find(row=>row.opportunityId===opportunity.id);
  return <div className={s.page}><header className={s.heading}><h1>{agreement ? "Opportunity Agreement" : "Opportunity Details"}</h1></header>
    <nav className={s.tabs} aria-label="Choose opportunity">{opportunities.map(o => <LinkButton key={o.id}
      href={dest(base, view, { level: o.levelId })} aria-current={o.id === opportunity.id ? "page" : undefined} size="sm">{o.title}</LinkButton>)}</nav>
    {agreement ? <AssignmentCard><h2>{opportunity.role} Assignment</h2><p>{opportunity.title}</p>
      <Status value={task.status}/>{accepted ? <section><p>Accepted {accepted.acceptedAt.slice(0,10)} · {accepted.acceptedBy ?? "Demo participant"} · {accepted.version ?? "Original demo terms"}</p>{accepted.terms ? <ul>{accepted.terms.map(term=><li key={term}>{term}</li>)}</ul>:<AssignmentTerms opportunityId={opportunity.id}/>}</section> : <AssignmentTerms opportunityId={opportunity.id}/>}
      <LinkButton className={s.primary} href={missionUrl(base, mission.id, task.id)}>{task.status === "Completed" ? "Review acceptance" : "Open assignment task"}</LinkButton>
    </AssignmentCard> : <OpportunityCard brand={opportunity.title} airaWordmark={opportunity.id === "aira"} title={opportunity.role}
      description={level.about} badge={<div className={d.meta}><span className={d.caption}>Level {level.number} · {opportunity.code}</span><Status value={level.status}/></div>}>
      <ul className={d.objectives}>{level.objectives.map(x => <li key={x}>{x}</li>)}</ul>
      <LinkButton className={s.primary} href={levelUrl(base, level.id) + (accepted ? "#level-small-jobs" : "")}>{accepted ? "Open training jobs" : "Open level missions"}</LinkButton>
      <Link href={dest(base, "opportunity-agreement", { level: level.id })}>View assignment terms</Link>
      <Link href={dest(base, "training-resources", { topic: opportunity.id })}>Open training</Link>
      <Link href={dest(base, "share-resources", { opportunity: opportunity.id })}>Program resources</Link>
      {accepted && <Link href={dest(base,"admission-tracker",{opportunity:opportunity.id})}>Open admission tracker</Link>}
    </OpportunityCard>}</div>;
}
export function DemoJourney({ base, state, query, view, revision }: DemoPageProps) {
  const data = derive(state), levelId = singular(query.level), missionId = singular(query.mission);
  const common = { data, base };
  switch (view) {
    case "journey-map": return <Journey {...common}/>;
    case "level-details": {
      const level = data.levels.find(l => l.id === levelId);
      return level ? <LevelDetail {...common} level={level} filter={singular(query.filter)}/> : <Feedback>Choose a level from <Link href={dest(base, "journey-map")}>My Journey</Link>.</Feedback>;
    }
    case "missions": {
      const rows: MissionSummary[] = data.missions.map(m => ({
        key: m.id, title: m.title, subtitle: m.description, minutes: m.minutes, required: m.required, category: m.category, status: m.status,
        opportunity: data.levels.find(l => l.id === m.levelId)?.title, progress: m.progress,
        href: missionUrl(base, m.id), group: m.category === "Admissions" ? "record" : m.category === "Outreach" ? "work" : "learn",
        due: null, completed: m.status === "Completed", completedDay: m.completedAt?.slice(0, 10) ?? null,
        actionLabel: m.status === "Completed" ? "Review" : m.status === "Locked" ? "Requirements" : m.status === "Pending Verification" ? "View status" : m.status === "Available" ? "Open" : "Continue"
      }));
      rows.push({ key: "cycle-"+data.monthly.month, title: "Monthly earning plan", subtitle: "Review verified admissions and progress toward this month’s planning target.",
        group: "record", category: "Monthly planning", recurring: true, required: false, href: dest(base,"monthly-review"), due: null, completed: data.monthly.earned >= data.monthly.target,
        completedDay: null, status: data.monthly.earned >= data.monthly.target ? "Completed" : "In Progress", actionLabel: "View month",
        progress: Math.min(100,Math.floor(100*data.monthly.earned/Math.max(1,data.monthly.target))) });
      return <div className={s.page}><header className={s.heading}><h1>My Missions</h1><p>Your learning, practice and admissions work.</p></header>
        <MissionList base={base} userId={participant.id} today={state.clock.slice(0, 10)} missions={rows} showPractice={false} truncated={false} tab={singular(query.tab) ?? "today"}/>
        <Link className={s.textLink} href={dest(base, "journey-map")}>Explore all levels <ArrowRight size={14}/></Link></div>;
    }
    case "mission-details": {
      const mission = missionId ? data.missions.find(m => m.id === missionId) : data.missions.find(m => m.status === "In Progress") ?? data.missions.find(m => m.status === "Available");
      if (!mission) return <Feedback>Open <Link href={dest(base, "missions")}>My Missions</Link> to choose a mission.</Feedback>;
      const task = singular(query.task);
      return <MissionDetail {...common} mission={mission} taskId={task} revision={revision} response={task ? state.taskProgress[task]?.answer : undefined}/>;
    }
    case "training-resources": return <Training {...common} topic={singular(query.topic)} resource={singular(query.resource)}/>;
    case "practice-room": return <Practice {...common} scenario={singular(query.scenario)} revision={revision}/>;
    case "opportunity-agreement":
    case "opportunity-details": return <Opportunity {...common} assignments={state.assignments} levelId={levelId} agreement={view === "opportunity-agreement"}/>;
    default: return null;
  }
}
