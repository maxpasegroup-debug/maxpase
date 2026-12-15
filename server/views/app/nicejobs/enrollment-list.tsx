import type { ReactNode } from "react";
import { ArrowRight, BookOpenCheck, ClipboardCheck } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Progress } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { AdminRecordsTable } from "@client/components/ui/admin-records-table";
import type { onboardingService } from "@server/services/nicejobs/onboarding";
import cards from "@client/app/app/nicejobs/explore-opportunities.module.css";
import styles from "@client/app/app/nicejobs/enrollments.module.css";

type Enrollment = Awaited<ReturnType<typeof onboardingService.list>>["records"][number];
type Href = (changes: Record<string, string | undefined>) => string;

export const enrollmentQueues = [
  {value: "ALL", label: "All enrollments"},
  {value: "REVIEW_REQUIRED", label: "Evidence awaiting review"},
  {value: "OVERDUE", label: "Overdue work"},
  {value: "UNASSIGNED", label: "Missing reviewer"},
  {value: "READINESS", label: "Readiness decisions"},
];

export function trainingLabel(value: string) {
  if (value === "OJT") return value;
  const words = value.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function TrainingStatus({ value }: { value: string }) {
  return <span className={styles.badge} data-status={value}>{trainingLabel(value)}</span>;
}

export function TrainingProgress({ title, progress, configured }: {
  title: string; progress: Enrollment["orientation"]; configured: boolean;
}) {
  return <div className={styles.progress}>
    <div><strong>{title}</strong><span>{configured && progress.required > 0
      ? `${progress.completed} of ${progress.required} complete`
      : configured ? "No mandatory requirements" : "Not configured"}</span></div>
    {configured && progress.required > 0 && <Progress aria-label={title + " completion"}
      value={progress.completed} maxValue={progress.required}
      classNames={{ track: styles.track, indicator: styles.fill }} />}
  </div>;
}

function EnrollmentFacts({ row }: { row: Enrollment }) {
  const missing = Object.entries(row.configuration).filter(([, configured]) => !configured);
  return <dl className={styles.facts}>
    <div><dt>Participant</dt><dd>{row.candidate}</dd></div>
    <div><dt>Trainer</dt><dd>{row.reviewer}</dd></div>
    <div><dt>Readiness reviewer</dt><dd>{row.readinessReviewer}</dd></div>
    <div><dt>Readiness</dt><dd>{trainingLabel(row.readinessStatus)}</dd></div>
    <div><dt>Attention</dt><dd>{trainingLabel(row.attention)}</dd></div>
    <div><dt>Evidence awaiting review</dt><dd>{row.reviewQueue}</dd></div>
    <div><dt>Pending milestones</dt><dd>{row.pendingMilestones}</dd></div>
    <div><dt>Overdue requirements</dt><dd>{row.overdue}</dd></div>
    {row.oldestReviewAt && <div><dt>Oldest pending evidence</dt><dd><time dateTime={row.oldestReviewAt.toISOString()}>
      {row.oldestReviewAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</time></dd></div>}
    {row.paused && <div><dt>Calendar</dt><dd>Training paused. Original dates still apply.</dd></div>}
    {missing.length > 0 && <div><dt>Awaiting configuration</dt><dd>{missing.map(([key]) => trainingLabel(key)).join(", ")}</dd></div>}
  </dl>;
}

function ProgressPair({ row }: { row: Enrollment }) {
  return <div className={styles.progressPair}>
    <TrainingProgress title="Orientation" progress={row.orientation} configured={row.configuration.orientation}/>
    <TrainingProgress title="On-the-job training" progress={row.ojt} configured={row.configuration.ojt}/>
  </div>;
}

export function EnrollmentList({ rows, own, assigned, href, filters, filtered, reset, next, cursor, navigation, directory }: {
  rows: Enrollment[]; own: boolean; assigned: boolean; href: Href; filters: ReactNode; filtered: boolean;
  reset: string; next?: string | null; cursor?: string; navigation: ReactNode; directory?: {queue: string; applicationsHref?: string};
}) {
  const title = own ? "My enrollments" : assigned ? "Assigned training reviews" : "Orientation and OJT";
  const detailUrl = (row: Enrollment) => href({ reference: row.reference, cursor, section: own ? "records" : undefined });
  return <section className={styles.page}>
    <header className={directory ? styles.directoryHeading : styles.heading}><div><h1>{title}</h1><p>{own ? "Open an enrollment to continue your training or check feedback."
      : assigned ? "Open an assigned enrollment to review submitted evidence or a readiness request."
      : "Find participants, review practical work and make readiness decisions."}</p></div>{directory && navigation}</header>
    {!directory && navigation}
    {!own && rows.length > 0 && <dl className={styles.metrics} aria-label="Work on this page">
      <div><dt>Awaiting evidence review</dt><dd>{rows.reduce((n, r) => n + r.reviewQueue, 0)}</dd></div>
      <div><dt>Overdue requirements</dt><dd>{rows.reduce((n, r) => n + r.overdue, 0)}</dd></div>
      <div><dt>Readiness reviews</dt><dd>{rows.filter(r => r.status === "READINESS_REVIEW").length}</dd></div>
    </dl>}
    {directory && <nav className={styles.queues} aria-label="Enrollment queues">{enrollmentQueues.map(q =>
      <Anchor key={q.value} href={href({queue: q.value === "ALL" ? undefined : q.value, cursor: undefined})}
        aria-current={directory.queue === q.value ? "page" : undefined}>{q.label}</Anchor>)}</nav>}
    {filters}
    {!rows.length ? <section className={directory ? styles.directoryEmpty : styles.empty}>
      {own ? <BookOpenCheck aria-hidden="true"/> : <ClipboardCheck aria-hidden="true"/>}
      <h2>{cursor ? "No more enrollments on this page" : filtered ? "No matching enrollments" : own ? "No enrollments yet" : assigned ? "No assigned reviews" : "No enrollments yet"}</h2>
      <p>{cursor ? "Return to the first page to see earlier records." : filtered ? "Try changing the search or clearing the filters." : own
        ? "Your training record appears after you accept an offer and enroll." : assigned ? "Enrollments assigned to you for review will appear here." : "Participants appear here after accepting a job offer. Open an enrollment to follow their orientation and practical training."}</p>
      {filtered && !cursor && !directory && <Anchor href={reset}>Clear filters</Anchor>}
      {directory?.applicationsHref && !cursor && !filtered && <Anchor href={directory.applicationsHref}>View applications <ArrowRight size={16} aria-hidden="true"/></Anchor>}
      {own && !filtered && !cursor && <Anchor href={href({ view: "my-applications", section: undefined })}>My Applications <ArrowRight size={16}/></Anchor>}
    </section> : own ? <div className={cards.list}>{rows.map(row => <article className={cards.job} key={row.id}>
      <div className={cards.cardTop}><span className={cards.brand}><BookOpenCheck size={18} aria-hidden="true"/>{row.division}</span><TrainingStatus value={row.status}/></div>
      <h2 className={styles.cardTitle}>{row.title}</h2><p className={styles.secondary}>Job version {row.version}</p>
      <ProgressPair row={row}/>
      <Disclosure title="Enrollment details"><EnrollmentFacts row={row}/></Disclosure>
      <Anchor className={cards.details} href={detailUrl(row)}>Open enrollment <ArrowRight size={16} aria-hidden="true"/></Anchor>
    </article>)}</div> : <AdminRecordsTable className={styles.table} label={title}
      columns={["Participant and role", "Training status", "Review workload", "Enrollment"]}
      rows={rows.map(row => ({
        key: row.id,
        sortValues: [row.candidate, row.status, String(row.reviewQueue), row.title],
        cells: [
          <div key="person"><strong>{row.candidate}</strong><p>{row.title}</p><small>{row.division} · v{row.version}</small></div>,
          <div key="status"><TrainingStatus value={row.status}/><p>Readiness · {trainingLabel(row.readinessStatus)}</p></div>,
          <div key="work"><strong>{row.reviewQueue} awaiting review</strong><p>{row.overdue} overdue · {row.pendingMilestones} pending milestones</p></div>,
          <div key="record"><Anchor href={detailUrl(row)}>{assigned ? "Open review" : "Open enrollment"} <ArrowRight size={16}/></Anchor>
            <Disclosure title="Record details"><ProgressPair row={row}/><EnrollmentFacts row={row}/></Disclosure></div>,
        ],
      }))}/>}
    {(next || cursor) && <nav className={styles.pager} aria-label="Enrollment pages">
      {cursor && <Anchor href={href({ cursor: undefined, section: own ? "records" : undefined })}>First page</Anchor>}
      {next && <Anchor href={href({ cursor: next, section: own ? "records" : undefined })}>Next page <ArrowRight size={16}/></Anchor>}
    </nav>}
  </section>;
}
