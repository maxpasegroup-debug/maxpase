import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, ChevronRight, FilePenLine, FolderOpen, Globe2, LockKeyhole, Plus, Search } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { HiddenField } from "@client/components/ui/hidden-field";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { JobDraftFields } from "@client/app/app/nicejobs/job-draft-fields";
import styles from "@client/app/app/nicejobs/job-templates.module.css";
import type { niceJobsService } from "@server/services/nicejobs/service";

type Library = Awaited<ReturnType<typeof niceJobsService.jobs>>;
type Options = Awaited<ReturnType<typeof niceJobsService.options>>;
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

export function JobTemplateLibrary({ mode, jobs, options, query, href, base, compose }: {
  mode: string; jobs: Library | null; options: Options; query: Query; href: Href; base: string; compose: boolean;
}) {
  const selectedDivision = typeof query.divisionId === "string" ? query.divisionId : "";
  const search = typeof query.search === "string" ? query.search : "";
  const status = mode === "templates" && typeof query.status === "string" ? query.status : "";
  const filtered = Boolean(search || selectedDivision || status || query.jobId);
  const clearHref = href({ search: undefined, divisionId: undefined, status: undefined, jobId: undefined, cursor: undefined });
  const newHref = href({ compose: "new" });
  if (compose && options.canCreate) {
    return <div className={styles.workspace}>
      <header className={styles.detailHeader}>
        <Anchor className={styles.textLink} href={href({})}><ArrowLeft size={16}/> Back to job templates</Anchor>
        <h1>Create a job draft</h1><p>Save the basics first. You can then configure applications and prepare the job for publication.</p>
      </header>
      <div className={styles.editor}>
        <JobForm realm="jobs" operation="create" label="Save draft">
          {options.readJobs && <HiddenField name="openDraft" value="1" />}
          <JobDraftFields divisions={options.divisions.filter(d => options.createIds.includes(d.id)).map(({id, name}) => ({id, name}))} selectedDivision={selectedDivision} canAddBusinessArea={options.canAddBusinessArea}/>
        </JobForm>
      </div>
    </div>;
  }
  return <div className={styles.workspace}>
    <header className={styles.libraryHeader}>
      <div><h1>Job templates</h1><p>{options.canCreate ? "Create drafts and manage job postings." : "Find job postings and review their versions."}</p></div>
      {options.canCreate ? <Anchor className={styles.primary} href={newHref}><Plus size={18}/> Create job draft</Anchor> : <div className={styles.restricted}>
        <span><LockKeyhole size={14}/> Draft creation restricted</span>
        <small>Requires posting access for the company and a business area.</small>
      </div>}
    </header>
    <section className={styles.library} aria-label="Job library">
      <AdminTabNav className={styles.tabs} aria-label="Job template views">
        {([["templates", "All jobs"], ["drafts", "Drafts"], ["published", "Published"]] as const).map(([view, label]) =>
          <Anchor key={view} href={href({view, status: undefined})} aria-current={mode === view ? "page" : undefined}>{label}</Anchor>)}
      </AdminTabNav>
      <Form key={[mode, search, status, selectedDivision].join("/")} action={base} method="get" role="search" aria-label="Search job templates" className={styles.filters}>
        <WorkspaceReturnFields query={query}/><HiddenField name="view" value={mode}/><HiddenField name="companyId" value={options.companyId}/>
        {typeof query.jobId === "string" && <HiddenField name="jobId" value={query.jobId}/>}
        <TextField className={styles.search} label="Search jobs" name="search" type="search" maxLength={200} defaultValue={search} placeholder="Job title or code" startContent={<Search size={16} aria-hidden="true"/>}/>
        <ChoiceField label="Business area" name="divisionId" defaultValue={selectedDivision} options={[{value:"", label:"All business areas"}, ...options.divisions.map(d => ({value:d.id, label:d.name}))]}/>
        {mode === "templates" && <ChoiceField label="Status" name="status" defaultValue={status} options={[{value:"", label:"All statuses"}, ...Object.entries(statusLabels).filter(([key]) => key !== "HISTORICAL").map(([value,label]) => ({value,label}))]}/>}
        <Button type="submit" variant="bordered" className={styles.secondary}>Apply filters</Button>
        {filtered && <Anchor className={styles.textLink} href={clearHref}>Clear filters</Anchor>}
      </Form>
      {jobs?.records.length ? <ul className={styles.records} aria-label="Job versions">
        {jobs.records.map(job => <li key={job.id}>
          <Anchor className={styles.record} href={href({ versionId: job.id })} aria-label={`Manage ${job.title}, version ${job.number}`}>
            <span className={styles.jobIdentity}>
              <span className={styles.jobIcon}>{job.publishedAt ? <BriefcaseBusiness size={20}/> : <FilePenLine size={20}/>}</span>
              <span><strong>{job.title}</strong><small>{job.template.code} · v{job.number}</small></span>
            </span>
            <span className={styles.area}>{job.areas.map(a => a.division.name).join(" / ")}</span>
            <span className={styles.state}><TemplateStatus job={job}/><small>{job.template.visibility === "PUBLIC" ? <Globe2 size={13}/> : <LockKeyhole size={13}/>} {job.template.visibility === "PUBLIC" ? "Public audience" : "Internal"}</small></span>
            <span className={styles.updated}><small>Updated</small><time dateTime={job.updatedAt.toISOString()}>{dateFormat.format(job.updatedAt)}</time></span>
            <ChevronRight size={17} className={styles.chevron}/>
          </Anchor>
        </li>)}
      </ul> : <div className={styles.empty}><FolderOpen size={28}/><h2>{!options.readJobs ? "Job list unavailable" : filtered ? "No matching jobs" : mode === "published" ? "No published jobs yet" : mode === "drafts" ? "No drafts yet" : "No job templates yet"}</h2>
        {filtered ? <Anchor href={clearHref}>Clear filters</Anchor> : options.canCreate && <Anchor href={newHref}>Create a job draft</Anchor>}
      </div>}
      {jobs?.nextCursor && <div className={styles.pagination}><Anchor className={styles.textLink} href={href({cursor:jobs.nextCursor})}>Next page <ArrowRight size={15}/></Anchor></div>}
    </section>
    {mode === "templates" && options.canCreate && (options.canSeed || options.canSeedOpportunities) && <Disclosure title="Catalogue setup">
      {options.canSeed && <JobForm realm="jobs" operation="seed" label="Configure initial catalogue" confirm/>}
      {options.canSeedOpportunities && <JobForm realm="jobs" operation="seed-opportunities" label="Create initial opportunity drafts" confirm/>}
    </Disclosure>}
  </div>;
}
