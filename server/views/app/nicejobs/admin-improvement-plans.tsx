import { ArrowRight, BookOpen, CalendarDays, ChevronDown, ChevronRight, ClipboardCheck, ListFilter, Search } from "lucide-react";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import type { performanceService } from "@server/services/nicejobs/performance";
import { label, type Href } from "./performance-records";
import styles from "./admin-improvement-plans.module.css";

type Plans = Awaited<ReturnType<typeof performanceService.pips>>;
type Options = Awaited<ReturnType<typeof performanceService.options>>;
const statuses = ["DRAFT", "ACTIVE", "UNDER_REVIEW", "COMPLETED", "CANCELLED"];
const reviewDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function AdminImprovementPlans({ plans, options, filters, href, base, reportsHref, frameworksHref, cursor }: {
  plans: Plans; options: Options; filters: Record<string, string>; href: Href; base: string;
  reportsHref?: string; frameworksHref?: string; cursor?: string;
}) {
  const { companyId, divisionId, jobId, assignmentId, search, pipStatus, from, until, frameworkVersionId } = filters;
  const advanced = Boolean(divisionId || jobId || assignmentId || from || until);
  const filtered = Boolean(advanced || search || pipStatus);
  const clear = href({ search: undefined, pipStatus: undefined, divisionId: undefined, jobId: undefined,
    assignmentId: undefined, from: undefined, until: undefined, cursor: undefined });
  const workers = new Map(options.workers.map(worker => [worker.id, worker.name]));
  const jobs = new Map(options.jobs.map(job => [job.templateId, job.title]));
  return <section className={styles.page} aria-labelledby="improvement-plans-title">
    <header className={styles.heading}>
      <div><h1 id="improvement-plans-title">Improvement plans</h1><p>Track participant progress and upcoming plan reviews.</p></div>
      {frameworksHref && <Link className={styles.secondary} href={frameworksHref}><BookOpen size={17} aria-hidden="true"/>Frameworks</Link>}
    </header>
    <section className={styles.board} aria-label="Plan directory">
      <Form method="get" action={base} className={styles.filters} key={JSON.stringify(filters)}>
        <HiddenField name="view" value="pips"/>
        {companyId && <HiddenField name="companyId" value={companyId}/>}
        {frameworkVersionId && <HiddenField name="frameworkVersionId" value={frameworkVersionId}/>}
        <div className={styles.primaryFilters}>
          <TextField name="search" label="Search plans" placeholder="Search by plan title" defaultValue={search} maxLength={200}
            startContent={<Search size={17} aria-hidden="true"/>}/>
          <ChoiceField name="pipStatus" label="Status" defaultValue={pipStatus ?? ""}
            options={[{ value: "", label: "All statuses" }, ...statuses.map(value => ({ value, label: label(value) }))]}/>
          <Button type="submit" color="primary">Apply filters</Button>
        </div>
        <details className={styles.more} open={advanced}>
          <summary><ListFilter size={16} aria-hidden="true"/>More filters<ChevronDown size={14} aria-hidden="true"/></summary>
          <div className={styles.fields}>
            <ChoiceField name="divisionId" label="Division" defaultValue={divisionId ?? ""} options={[{ value: "", label: "All divisions" },
              ...options.divisions.map(d => ({ value: d.id, label: d.name }))]}/>
            <ChoiceField name="jobId" label="Job" defaultValue={jobId ?? ""} options={[{ value: "", label: "All jobs" },
              ...Array.from(jobs, ([value, name]) => ({ value, label: name }))]}/>
            <ChoiceField name="assignmentId" label="Participant" defaultValue={assignmentId ?? ""} options={[{ value: "", label: "All participants" },
              ...Array.from(workers, ([value, name]) => ({ value, label: name }))]}/>
            <TextField name="from" type="date" label="Plan start from" defaultValue={from}/>
            <TextField name="until" type="date" label="Plan start before" defaultValue={until}/>
          </div>
          {options.truncated && <p>Narrow the division or job to find more participants.</p>}
        </details>
        {search && <Link href={href({ search: undefined, cursor: undefined })}>Clear search</Link>}
      </Form>
      {plans.records.length ? <>
        <header className={styles.resultsHeading}><h2>{filtered ? "Matching plans" : "All plans"}</h2>
          {filtered && <Link href={clear}>Clear filters</Link>}</header>
        <ul className={styles.rows}>{plans.records.map(plan => <li key={plan.id}>
          <Link className={styles.plan} href={href({ view: "pip-detail", pipId: plan.id, reviewCursor: undefined })}>
            <div className={styles.identity}><strong>{plan.title}</strong><small>
              {workers.has(plan.assignmentId) && <>{workers.get(plan.assignmentId)} · </>}{plan.released ? "Shared with participant" : "Not shared with participant"}
            </small></div>
            <span className={styles.status} data-status={plan.status}>{label(plan.status)}</span>
            <div className={styles.date}><small><CalendarDays size={13} aria-hidden="true"/>Review date</small>
              <time dateTime={plan.reviewAt.toISOString()}>{reviewDate.format(plan.reviewAt)} UTC</time></div>
            <ChevronRight size={17} aria-hidden="true"/>
          </Link>
        </li>)}</ul>
      </> : <div className={styles.empty}>
        <span className={styles.emptyIcon}>{filtered ? <Search size={26} aria-hidden="true"/> : <ClipboardCheck size={28} aria-hidden="true"/>}</span>
        <h2>{filtered ? "No matching plans" : cursor ? "No more plans" : "No improvement plans yet"}</h2>
        {filtered ? <><p>Try another title or clear your filters.</p><Link href={clear}>Clear filters<ArrowRight size={15} aria-hidden="true"/></Link></>
          : !cursor && reportsHref ? <><p>Plans created from participant performance reports appear here.</p>
            <Link href={reportsHref}>View performance reports<ArrowRight size={15} aria-hidden="true"/></Link></> : null}
      </div>}
      {(cursor || plans.nextCursor) && <nav className={styles.pager} aria-label="Plan pages">
        {cursor && <Link href={href({ cursor: undefined })}>First page</Link>}
        {plans.nextCursor && <Link href={href({ cursor: plans.nextCursor })}>Next plans<ArrowRight size={15} aria-hidden="true"/></Link>}
      </nav>}
    </section>
  </section>;
}
