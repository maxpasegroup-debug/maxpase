import { ArrowRight, BookOpen, BriefcaseBusiness, Check, ChevronRight, Layers3, LockKeyhole, Megaphone, UsersRound, Video } from "lucide-react";
import { JourneyMapView } from "@client/app/app/nicejobs/journey-map-view";
import { LegacyLessonAnchor, StudyRefresh } from "@client/app/app/nicejobs/job-lesson-reader";
import { journeyMarkers } from "@client/app/app/nicejobs/journey-markers";
import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { Link } from "@client/components/ui/navigation";
import { jobLevelLabels, type JobLevelTool } from "@client/lib/nicejobs-dashboard";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import styles from "@client/app/app/nicejobs/job-levels.module.css";

export function jobLevelHref(base: string, level: ParticipantLevel) {
  return base + "?" + new URLSearchParams({ view: "level-details", ...(level.jobKey ? { job: level.jobKey } : { level: level.id }), ...(level.assignment && {assignmentId:level.assignment.id}) });
}

const jobTabs = [
  { key: "job-details", icon: BriefcaseBusiness },
  { key: "lessons", icon: BookOpen },
  { key: "live-sessions", icon: Video },
  { key: "level-leads", icon: UsersRound },
  { key: "share-resources", icon: Megaphone },
] as const;

export function JobSections({ base, level, activeTool }: { base: string; level: ParticipantLevel; activeTool?: JobLevelTool }) {
  if (!level.jobKey || level.status === "Locked" || level.status === "Coming soon") return null;
  const href = jobLevelHref(base, level);
  return <nav id="job-tools" className={styles.sections} aria-label="In this job">
    {!activeTool && <LegacyLessonAnchor href={href + "&tool=lessons"}/>}
    {jobTabs.map(({ key, icon: Icon }) => <Link key={key} href={href + "&tool=" + key}
      aria-current={(activeTool ?? "job-details") === key ? "page" : undefined}>
      <Icon size={18} aria-hidden/>{jobLevelLabels[key]}</Link>)}
  </nav>;
}

export function JobLevelsHome({ base, levels, active, error, trail, page }: {
  base: string; levels: ParticipantLevel[]; active?: ParticipantLevel; error: boolean; trail?: boolean; page?: number;
}) {
  const completed = levels.filter(level => level.status === "Completed").length;
  const inProgress = levels.filter(level => level.status === "Active").length;
  const lessons = levels.reduce((sum, level) => ({
    done: sum.done + (level.learning?.completed ?? 0), total: sum.total + (level.learning?.total ?? 0),
  }), { done: 0, total: 0 });
  const percent = lessons.total ? Math.floor(100 * lessons.done / lessons.total) : 0;
  const number = active && levels.indexOf(active) + 1;
  const perPage = journeyMarkers.length;
  const requestedPage = page && Number.isSafeInteger(page) && page > 0 ? page - 1 : Math.floor(((number || 1) - 1) / perPage);
  const group = Math.max(0, Math.min(Math.ceil(levels.length / perPage) - 1, requestedPage));
  const start = group * perPage;
  const localLevel = (number || 1) - 1 - start;
  const mapHref = base + "?view=journey-map&layout=trail";
  const states = { Active:"active", Available:"available", Completed:"completed", Locked:"locked", "Coming soon":"locked" } as const;
  return <div className={styles.page}>
    <StudyRefresh awaitingReview={levels.some(level => level.learning?.awaitingReview)}/>
    <header className={styles.hero}>
      <div className={styles.heroText}><h1>Your Levels</h1>
        {active ? <><p>Level {number} <span aria-hidden>·</span> {active.name}</p>
          <Link className={styles.primary} href={jobLevelHref(base, active)}>
            {active.status === "Active" ? "Continue level" : active.status === "Locked" ? "View requirements" : active.status === "Completed" ? "Review level" : "Explore level"}<ArrowRight size={16} aria-hidden/>
          </Link></> : <p>Your jobs and their lessons appear here as they become available.</p>}
      </div>
      <div className={styles.doorway} aria-hidden="true"><NiceJobsLogo themed symbolOnly/></div>
    </header>
    {error && <p role="status" className={styles.notice}>Some level information could not be loaded. <Link href={base + "?view=journey-map"}>Try again</Link></p>}
    <div className={styles.columns}><section className={styles.path}>
      <header className={styles.sectionHead}><h2>Level path</h2>{levels.length > 0 && <span>{completed} of {levels.length} complete</span>}</header>
      {levels.length > 0 && <div className={styles.mapLinks}><Link href={trail ? base + "?view=journey-map" : mapHref}>{trail ? "View level list" : "View journey map"}</Link></div>}
      {trail && levels.length > 0 ? <>
        <JourneyMapView key={group} current={localLevel >= 0 && localLevel < perPage ? localLevel : -1}
          milestones={levels.slice(start, start + perPage).map((level, i) => ({
            number:start + i + 1, name:level.name, role:level.role, state:level.status, visualState:states[level.status], progress:level.progress,
            link:jobLevelHref(base, level), action:level.status === "Locked" ? "View requirements" : "Open level"
          }))}/>
        {levels.length > perPage && <nav className={styles.mapLinks} aria-label="Journey map pages">
          {group > 0 && <Link href={mapHref + "&page=" + group}>Previous levels</Link>}
          {start + perPage < levels.length && <Link href={mapHref + "&page=" + (group + 2)}>Next levels</Link>}
        </nav>}
      </> : levels.length ? <ol className={styles.list}>{levels.map((level, i) => {
        const current = level === active;
        const study = level.status !== "Locked" && level.learning;
        const state = study && study.expired ? "Start again" : study && study.needsRevision ? "Revision requested"
          : study && study.awaitingReview ? "Awaiting review" : level.status === "Active" ? "In progress" : level.status;
        return <li key={level.jobKey ?? level.id}><Link className={styles.row} href={jobLevelHref(base, level)} data-current={current || undefined}>
          <span className={styles.levelNumber} aria-hidden>{level.status === "Completed" ? <Check size={19}/> : String(i + 1).padStart(2, "0")}</span>
          <span className={styles.rowText}><small>Level {i + 1}</small><strong>{level.name}</strong>
            {study && <small>{study.completed} of {study.total} lessons complete{study.needsStart && " · " + study.days + (study.days === 1 ? " day" : " days")}</small>}
          </span>
          <span className={styles.state} data-state={level.status}>{level.status === "Locked" && <LockKeyhole size={12} aria-hidden/>}{state}</span>
          <ChevronRight size={17} aria-hidden/>
        </Link></li>;
      })}</ol> : <div className={styles.empty}><Layers3 aria-hidden/><p>{error ? "Your level list is currently unavailable." : "There are no published jobs available to you yet."}</p></div>}
    </section>
    <aside className={styles.aside}><section className={styles.progress}><header><BookOpen size={20} aria-hidden/><h2>Your progress</h2></header>
      {lessons.total > 0 && <div className={styles.lessonTotal}>
        <div className={styles.ring} role="progressbar" aria-label="Overall lesson completion" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={percent} style={{ backgroundImage: `conic-gradient(var(--nj-primary) ${percent}%, var(--nj-line) 0)` }}>
          <strong>{percent}%</strong>
        </div>
        <div><strong>Lessons complete</strong><small>{lessons.done} of {lessons.total} across your levels</small></div>
      </div>}
      <div className={styles.counts}><div><strong>{error && !levels.length ? "—" : completed}</strong><span>Completed</span></div><div><strong>{error && !levels.length ? "—" : inProgress}</strong><span>In progress</span></div></div>
      <progress aria-label="Completed job levels" max={levels.length || 1} value={completed}/>
    </section></aside></div>
  </div>;
}
