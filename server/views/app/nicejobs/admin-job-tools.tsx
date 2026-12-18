import { ArrowUpRight, CalendarClock, BadgeCheck, BookOpen, ClipboardCheck, Trophy, Video } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { advisorTraining } from "@server/services/nicejobs/advisor-training";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { storedConfiguration } from "@server/services/nicejobs/programme-checklist";
import type { niceJobsService } from "@server/services/nicejobs/service";
import { AdvisorTrainingManagement } from "./advisor-training";
import { TrainingSessionsPanel } from "./training-sessions";
import { JobBonuses, LevelAdmissionQueue } from "./level-admissions";
import styles from "@client/app/app/nicejobs/admin-job-tools.module.css";

const sections = [
  { key: "lessons", label: "Lessons", icon: BookOpen, caption: "total" },
  { key: "sessions", label: "Live sessions", icon: Video, caption: "upcoming" },
  { key: "reviews", label: "Practice reviews", icon: ClipboardCheck, caption: "pending" },
  { key: "admissions", label: "Admission verification", icon: BadgeCheck, caption: "pending" },
  { key: "bonuses", label: "Bonus milestones", icon: Trophy, caption: "active" },
] as const;
type Version = Awaited<ReturnType<typeof niceJobsService.detail>>["version"];
type Query = Record<string, string | string[] | undefined>;
type Href = (changes: Record<string, string | undefined>) => string;

function jobSection(query: Query) {
  // Keep bookmarked session forms from the former Lessons subpage working.
  if (query.section === "lessons" && query.trainingTab === "sessions") return "sessions";
  return sections.find(item => item.key === query.section)?.key;
}

function trainingQuery(query: Query, section: "lessons" | "reviews") {
  return { ...query, trainingTab: section === "reviews" ? "reviews" : query.trainingTab === "create" ? "create" : "lessons",
    editLesson: section === "lessons" ? query.editLesson : undefined };
}

// Trainers without posting access can open the jobs they teach, without seeing drafts or employment terms.
export async function TrainingJobPostings({ userId, base, query }: { userId: string; base: string; query: Query }) {
  const jobs = await advisorTraining.trainingPostings(userId, typeof query.divisionId === "string" ? query.divisionId : undefined);
  const home = niceJobsControlHref(base, "templates", query);
  const href = (jobKey: string, section: "lessons" | "sessions" | "reviews") => home + "&" + new URLSearchParams({ jobKey, section });
  const job = jobs.find(row => row.key === query.jobKey);
  if (!job) return <section className={styles.tools}>
    <h1>Job postings</h1>
    {query.jobKey && <Feedback>This job is unavailable in your selected business area.</Feedback>}
    {!jobs.length ? <Feedback>No published jobs are available in this area.</Feedback> :
      <nav aria-label="Published jobs" className={styles.tiles}>{jobs.map(item =>
        <Link key={item.key} className={styles.tile} href={href(item.key, "lessons")} prefetch={false}>
          <span className={styles.line}><BookOpen size={18}/><span className={styles.count}>{item.key.split("/")[0]}</span><ArrowUpRight size={16}/></span>
          <strong>{item.title}</strong>
        </Link>)}</nav>}
  </section>;
  const section = jobSection(query);
  const selected = section === "sessions" ? "sessions" : section === "reviews" && job.canReview ? "reviews" : "lessons";
  const scope = { jobKey: job.key, divisionIds: job.areas };
  return <section className={styles.tools}>
    <Link href={home} className={styles.levelLink}>Back to job postings</Link><h1>{job.title}</h1>
    <nav className={styles.roles} aria-label={"Manage " + job.title}>
      <Link href={href(job.key, "lessons")} aria-current={selected === "lessons" ? "page" : undefined}>Lessons</Link>
      <Link href={href(job.key, "sessions")} aria-current={selected === "sessions" ? "page" : undefined}>Live sessions</Link>
      {job.canReview && <Link href={href(job.key, "reviews")} aria-current={selected === "reviews" ? "page" : undefined}>Practice reviews</Link>}
    </nav>
    {selected === "sessions" ? <TrainingSessionsPanel key={job.key} userId={userId} query={query}
      posting={{ ...scope, versionId: job.versionId, title: job.title, href: href(job.key, selected) }}/> :
      <AdvisorTrainingManagement key={job.key + selected} userId={userId} base={base} query={trainingQuery(query, selected)}
        job={{ scope, title: job.title, published: true, href: tab => href(job.key, tab) }}/>}
  </section>;
}

export async function adminJobTools({ userId, base, query, version, href, canReadJobLevels }: {
  userId: string; base: string; query: Query; version: Version; href: Href; canReadJobLevels?: boolean;
}) {
  // Only the current posting owns the live participant queues. Older versions are snapshots.
  if (!version.publishedAt || version.template.publishedVersionId !== version.id) return;
  const roles = storedConfiguration(version.configuration)?.posting?.roles;
  const jobs = roles?.length ? roles.map(role => ({ key: journeyJobKey(version.template.code, role.id), title: role.title }))
    : [{ key: version.template.code, title: version.title }];
  const job = query.jobKey === undefined ? jobs[0] : jobs.find(item => item.key === query.jobKey);
  const selected = jobSection(query);
  const str = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const url = (key: string, section = "overview") => href({ versionId: version.id, jobKey: key, section, fromLevels: str("fromLevels"), cursor: str("cursor") });
  if (!job) return { controls: <Feedback tone="warning">This role is unavailable. <Link href={url(jobs[0].key)}>Return to this posting</Link></Feedback> };
  const divisionIds = version.areas.map(area => area.divisionId).filter(id => !str("divisionId") || str("divisionId") === id);
  if (!divisionIds.length) return { controls: <Feedback>This job is outside the selected business area.</Feedback> };
  const scope = { jobKey: job.key, divisionIds };
  const { data, status } = await dashboardRead(() => advisorTraining.jobSummary(userId, { ...scope, versionId: version.id }));
  if (!data) return status === "UNAUTHORIZED" ? undefined : {
    controls: <Feedback tone="warning">Job tools could not be loaded. <Link href={url(job.key, selected)}>Try again</Link></Feedback>,
  };
  const allowed = sections.filter(item => data[item.key] !== null);
  if (!allowed.length && !selected) return;
  const published = version.template.status === "PUBLISHED";
  const controls = <div className={styles.tools}>
    {jobs.length === 1 && job.title !== version.title && <strong>{job.title}</strong>}
    {jobs.length > 1 && <nav className={styles.roles} aria-label="Job roles">
      <strong>Role</strong>{jobs.map(role => <Link key={role.key} href={url(role.key, selected)}
        aria-current={role.key === job.key ? "true" : undefined} prefetch={false}>{role.title}</Link>)}
    </nav>}
    {canReadJobLevels && published && version.template.visibility === "PUBLIC" &&
      version.engagement !== "INDEPENDENT_PARTNER" && version.engagement !== "NOT_CONFIRMED" &&
      <Link className={styles.levelLink} href={href({view:"templates", section:"levels", focusJob:job.key,
        jobId:undefined, status:undefined, divisionId:undefined, search:undefined}) + "#selected-job"}>
        <CalendarClock size={16} aria-hidden/>Level order &amp; lesson deadline<ArrowUpRight size={15} aria-hidden/>
      </Link>}
    <nav className={styles.tiles + " " + styles.sections} aria-label={"Manage " + job.title}>
      {allowed.map(({ key, icon: Icon, label, caption }) => <Link key={key} href={url(job.key, key)} prefetch={false}
        aria-current={selected === key ? "page" : undefined} className={styles.tile} data-tool={key}>
        <span className={styles.line}><span className={styles.icon}><Icon size={19} aria-hidden/></span>
          <span className={styles.count}>{data[key]} {caption}</span><ArrowUpRight size={16} aria-hidden/></span>
        <strong>{label}</strong>
      </Link>)}
    </nav>
  </div>;
  let panel;
  if (selected && data[selected] === null) {
    panel = <Feedback>You don’t have access to this tool for this job.</Feedback>;
  } else if (selected === "lessons" || selected === "reviews") {
    panel = <AdvisorTrainingManagement key={job.key + selected} userId={userId} base={base}
      query={trainingQuery(query, selected)}
      job={{ scope, title: job.title, published, href: tab => url(job.key, tab) }}/>;
  } else if (selected === "sessions") {
    panel = <TrainingSessionsPanel key={job.key} userId={userId} query={query}
      posting={{ ...scope, versionId: version.id, title: job.title, href: url(job.key, selected) }}/>;
  } else if (selected === "admissions") {
    panel = <LevelAdmissionQueue key={job.key} userId={userId} scope={scope} after={str("admissionAfter")} href={url(job.key, selected)}
      search={str("admissionSearch")} filter={str("admissionStatus")}/>;
  } else if (selected === "bonuses") {
    panel = <JobBonuses key={job.key} userId={userId} scope={scope} title={job.title} published={published}/>;
  }
  return { controls, panel, jobKey: job.key };
}
