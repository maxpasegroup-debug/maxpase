import type { ReactNode } from "react";
import type { futureChapters } from "@server/services/nicejobs/future-chapters";
import { initialJourneyJobs, orderedJourneyJobs } from "@client/lib/journey-job-placement";
import { JobLevelSettings } from "@client/app/app/nicejobs/job-level-settings";
import type { PostingLibraryChoice } from "@server/services/nicejobs/posting-resources";
import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { randomUUID } from "node:crypto";
import { Feedback } from "@client/components/ui/feedback";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { ArrowRight, BriefcaseBusiness, ChevronRight, FilePenLine, FolderOpen, Globe2, LockKeyhole, Plus, Search } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { HiddenField } from "@client/components/ui/hidden-field";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { AdminJobPosting } from "@client/app/app/nicejobs/admin-job-posting";
import styles from "@client/app/app/nicejobs/job-templates.module.css";
import type { niceJobsService } from "@server/services/nicejobs/service";

type Library = Awaited<ReturnType<typeof niceJobsService.jobs>>;
type Options = Pick<Awaited<ReturnType<typeof niceJobsService.options>>, "companyId" | "divisions" | "createIds" |
  "admissionProgrammes" | "levelJobs" | "postingPublishIds" | "readJobs">;
type Version = Library["records"][number];
type Query = Record<string, string | string[] | undefined>;
type Href = (changes: Record<string, string | undefined>) => string;

const statusLabels: Record<string, string> = {
  DRAFT: "Draft", REVIEW: "In review", PENDING_VERIFICATION: "Ready for review",
  APPROVED: "Approved", PUBLISHED: "Published", PAUSED: "Paused", ARCHIVED: "Archived", HISTORICAL: "Past version",
};
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function TemplateStatus({ job }: { job: Version }) {
  const status = job.publishedAt
    ? job.template.publishedVersionId === job.id ? job.template.status : "HISTORICAL"
    : job.template.status === "ARCHIVED" ? "ARCHIVED" : job.status;
  return <span className={styles.status} data-status={status}>{statusLabels[status] ?? status}</span>;
}

export function JobTemplateLibrary({ mode, jobs, options, query, href, base, compose, library, canReadJobLevels, levels, canReadVersions, versions }: {
  canReadJobLevels?: boolean; levels?: Awaited<ReturnType<typeof futureChapters.read>>; canReadVersions?: boolean; versions?: ReactNode;
  mode: string; jobs: Library | null; options: Options; query: Query; href: Href; base: string; compose: boolean; library?: PostingLibraryChoice[];
}) {
  const selectedDivision = typeof query.divisionId === "string" ? query.divisionId : "";
  const search = typeof query.search === "string" ? query.search : "";
  const status = mode === "templates" && typeof query.status === "string" ? query.status : "";
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const filtered = Boolean(search || selectedDivision || status || query.jobId);
  const clearHref = href({ search: undefined, divisionId: undefined, status: undefined, jobId: undefined, cursor: undefined });
  const levelHref = href({view:"templates", section:"levels", search:undefined, divisionId:undefined, status:undefined, jobId:undefined, cursor:undefined});
  const choices = new Map(levels?.jobChoices?.map(job => [job.key, job]));
  const rows = levels && orderedJourneyJobs(levels.levelJobs ?? initialJourneyJobs, [...choices.keys()]).map(key => {
    const job = choices.get(key)!;
    return { key, title:job.title, code:job.template.code, days:String(levels.lessonDays?.[key] ?? ""),
      href:href({view:"templates", versionId:job.id, jobKey:key, fromLevels:"1", divisionId:undefined,
        search:undefined, status:undefined, jobId:undefined, cursor:undefined}) };
  });
  const newHref = href({ compose: "new" });
  const divisions = options.divisions.filter(d => options.createIds.includes(d.id));
  const canPost = divisions.length > 0;
  if (compose && canPost) {
    return <div className={styles.workspace}>
      <header className={styles.detailHeader}>
        <AdminNavLink back href={href({})}>Back to job postings</AdminNavLink>
        <h1>Post a job</h1>
      </header>
      <AdminJobPosting programmes={options.admissionProgrammes} library={library} base={base} levelJobs={options.levelJobs} postingKey={randomUUID()} divisions={divisions} selectedDivision={selectedDivision} publishIds={options.postingPublishIds}/>
    </div>;
  }
  return <div className={styles.workspace}>
    <header className={styles.libraryHeader}>
      <div><h1>{mode === "published" ? "Published opportunities" : mode === "drafts" ? "Draft opportunities" : "Job postings"}</h1>
        {mode !== "drafts" && <p className={styles.jobHint}>{levels ? "Set the order participants unlock jobs and the time they have to finish each job’s lessons." :
          "Open a published job to manage lessons, resources, live sessions, practice reviews, admissions and bonuses."}</p>}</div>
      {canPost ? <Anchor className={styles.primary} href={newHref}><Plus size={18}/> Post a job</Anchor> : <div className={styles.restricted}>
        <span><LockKeyhole size={14}/> Draft creation restricted</span>
        <small>Requires posting access in a business area.</small>
      </div>}
    </header>
    {typeof query.savedJob === "string" && jobs?.records.some(job => job.id === query.savedJob) &&
      <Feedback tone="success">{mode === "published" ? "Job published." : "Draft saved."}</Feedback>}
    <section className={styles.library} aria-label="Job library">
      <AdminTabNav className={styles.tabs} aria-label="Job posting views">
        <Anchor href={href({view:"templates", status:undefined})} aria-current={mode === "templates" && !levels && !versions ? "page" : undefined}>All jobs</Anchor>
        {canReadJobLevels && <Anchor href={levelHref} aria-current={levels ? "page" : undefined}>Job levels</Anchor>}
        {([["drafts", "Drafts"], ["published", "Published"]] as const).map(([view, label]) =>
          <Anchor key={view} href={href({view, status: undefined})} aria-current={mode === view ? "page" : undefined}>{label}</Anchor>)}
        {canReadVersions && <Anchor href={href({view:"templates", section:"versions", search:undefined, status:undefined, jobId:undefined})}
          aria-current={versions ? "page" : undefined}>Version history</Anchor>}
      </AdminTabNav>
      {rows && levels ? <JobLevelSettings jobs={rows} expected={levels.expected} editable={levels.canPublish}
        focusJob={typeof query.focusJob === "string" ? query.focusJob : undefined}/> : versions ?? <>
      <AdminDirectoryFilters title="Find job postings" active={filtered}><Form key={[mode, search, status, selectedDivision].join("/")} action={base} method="get" role="search" aria-label="Search job postings" className={styles.filters}>
        <WorkspaceReturnFields query={query}/><HiddenField name="view" value={mode}/><HiddenField name="companyId" value={options.companyId}/>
        {typeof query.jobId === "string" && <HiddenField name="jobId" value={query.jobId}/>}
        <TextField className={styles.search} label="Search jobs" name="search" type="search" maxLength={200} defaultValue={search} placeholder="Job title or code" startContent={<Search size={16} aria-hidden="true"/>}/>
        <ChoiceField label="Business area" name="divisionId" defaultValue={selectedDivision} options={[{value:"", label:"All business areas"}, ...options.divisions.map(d => ({value:d.id, label:d.name}))]}/>
        {mode === "templates" && <ChoiceField label="Status" name="status" defaultValue={status} options={[{value:"", label:"All statuses"}, ...Object.entries(statusLabels).filter(([key]) => key !== "HISTORICAL").map(([value,label]) => ({value,label}))]}/>}
        <Button type="submit" variant="bordered" className={styles.secondary}>Apply filters</Button>
        {filtered && <Anchor className={styles.textLink} href={clearHref}>Clear filters</Anchor>}
      </Form></AdminDirectoryFilters>
      {jobs?.records.length ? <>
        <div className={styles.recordHead} aria-hidden="true">
          <span>Job and version</span><span>Business area</span><span>Status and audience</span><span>Updated</span>
        </div>
        <ul className={styles.records} aria-label="Job versions">
          {jobs.records.map(job => <li key={job.id}>
            <Anchor className={styles.record} href={href({ versionId: job.id, cursor })}>
              <span className={styles.jobIdentity}>
                <span className={styles.jobIcon} aria-hidden="true">{job.publishedAt ? <BriefcaseBusiness size={20}/> : <FilePenLine size={20}/>}</span>
                <span><strong>{job.title}</strong><small>{job.template.code} · v{job.number}</small></span>
              </span>
              <span className={styles.area}>{job.areas.map(a => a.division.name).join(" / ")}</span>
              <span className={styles.state}><TemplateStatus job={job}/><small>{job.template.visibility === "PUBLIC" ? <Globe2 size={13}/> : <LockKeyhole size={13}/>} {job.template.visibility === "PUBLIC" ? "Public audience" : "Internal"}</small></span>
              <span className={styles.updated}><small className={styles.dateLabel}>Updated</small><time dateTime={job.updatedAt.toISOString()}>{dateFormat.format(job.updatedAt)}</time></span>
              <ChevronRight size={17} className={styles.chevron} aria-hidden="true"/>
            </Anchor>
          </li>)}
        </ul></> : <div className={styles.empty}><FolderOpen size={28}/><h2>{!options.readJobs ? "Job list unavailable" : cursor ? "No more job postings" : filtered ? "No matching jobs" : mode === "published" ? "No published jobs yet" : mode === "drafts" ? "No drafts yet" : "No job postings yet"}</h2>
        {cursor ? <p>Return to the first page to see earlier results.</p> : filtered && <p>Change your search or clear the filters above.</p>}
      </div>}
      {(cursor || jobs?.nextCursor) && <nav className={styles.pagination} aria-label="Job result pages">
        {cursor && <Anchor className={styles.textLink} href={href({cursor:undefined})}>First page</Anchor>}
        {jobs?.nextCursor && <Anchor className={styles.textLink} href={href({cursor:jobs.nextCursor})}>Next page <ArrowRight size={15} aria-hidden="true"/></Anchor>}
      </nav>}
      </>}
    </section>
  </div>;
}
