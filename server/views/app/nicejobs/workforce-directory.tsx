import type { ReactNode } from "react";
import { ArrowRight, Building2, ChevronDown, Search, SlidersHorizontal, UsersRound } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { NativeSelect, TextField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { participantInitials } from "@client/lib/participant-language";
import { formatUserTime } from "@client/lib/timezone";
import type { employeeService } from "@server/services/nicejobs/employee";
import styles from "@client/app/app/nicejobs/workforce-directory.module.css";

type List = Awaited<ReturnType<typeof employeeService.workforce>>;
type Choices = Awaited<ReturnType<typeof employeeService.options>>;
type Href = (changes: Record<string, string | undefined>) => string;
const statusLabels: Record<string, string> = { ACTIVE: "Active", SUSPENDED: "Suspended", PREPARED: "Prepared", ENDED: "Ended" };

function AssignmentRow({ worker, href }: { worker: List["records"][number]; href: Href }) {
  const leads = worker.leadCounts;
  return <li className={styles.row}>
    <div className={styles.rowTitle}>
      <span className={styles.avatar} aria-hidden="true">{participantInitials(worker.name)}</span>
      <div><h3><Link href={href({ view: "worker-detail", assignmentId: worker.id, cursor: undefined })}>{worker.name}<ArrowRight size={15} aria-hidden="true"/></Link></h3>
        <p>{worker.title} · v{worker.version} · {worker.division}</p></div>
      <span className={styles.status} data-status={worker.status}>{statusLabels[worker.status] ?? worker.status}</span>
    </div>
    <details className={styles.activity}><summary>Assignment details <ChevronDown aria-hidden="true" size={15}/></summary>
      <dl className={styles.metrics}>
        <div><dt>Manager</dt><dd>{worker.manager ?? "Not assigned"}</dd></div>
        <div><dt>Start date</dt><dd>{worker.startDate ? formatUserTime(worker.startDate, "UTC") : "Not recorded"}</dd></div>
        <div><dt>Tasks in progress</dt><dd>{worker.workingTasks ?? "Unavailable"}</dd></div>
        <div><dt>Overdue tasks</dt><dd>{worker.overdueTasks ?? "Unavailable"}</dd></div>
        <div><dt>Open blockers</dt><dd>{worker.openBlockers ?? "Unavailable"}</dd></div>
        {!worker.readinessBacked && worker.status === "ACTIVE" && <div><dt>Assignment type</dt><dd>Direct assignment</dd></div>}
        {leads && <>
          <div><dt>Contacts today</dt><dd>{leads.contactsToday}</dd></div>
          <div><dt>Assigned leads</dt><dd>{leads.assigned}</dd></div>
          <div><dt>Pending follow-ups</dt><dd>{leads.pending}</dd></div>
          <div><dt>Overdue follow-ups</dt><dd>{leads.overdue}</dd></div>
        </>}
      </dl>
    </details>
  </li>;
}

export function WorkforceDirectory({ list, choices, filters, href, hasCursor, base, navigation, registrationsHref }: {
  list: List; choices: Choices; filters: Record<string, string>; href: Href; hasCursor: boolean;
  base: string; navigation: ReactNode; registrationsHref?: string;
}) {
  const advanced = ["managerId", "jobId", "status", "attention"].filter(key => filters[key]).length;
  const filtered = !!filters.search || advanced > 0;
  const resetHref = href({ managerId: undefined, jobId: undefined, status: undefined, attention: undefined, search: undefined, cursor: undefined });
  const division = choices.divisions.find(row => row.id === filters.divisionId);
  const fields = [
    { name: "companyId", label: "Company", all: "All authorized companies", items: [choices.company] },
    { name: "divisionId", label: "Division", all: "All authorized divisions", items: choices.divisions },
    { name: "jobId", label: "Job", all: "All jobs", items: choices.jobs },
    { name: "managerId", label: "Manager", all: "All managers", items: choices.managers },
    { name: "status", label: "Status", all: "All statuses", items: Object.entries(statusLabels).map(([id, name]) => ({ id, name })) },
    { name: "attention", label: "Attention", all: "All assignments", items: [
      ...(list.canFilterBlockers ? [{ id: "BLOCKED", name: "Open blockers" }] : []),
      ...(list.canFilterOverdue ? [{ id: "OVERDUE", name: "Overdue work" }] : []),
      { id: "NO_MANAGER", name: "Manager not assigned" },
    ] },
  ];

  return <section className={styles.page} aria-labelledby="people-goals-title">
    <header className={styles.heading}>
      <div><h1 id="people-goals-title">People and goals</h1>
        <p><Building2 aria-hidden="true" size={16}/>{list.company}{division && <> · {division.name}</>}</p></div>
      {navigation}
    </header>
    <section className={styles.directory} aria-labelledby="directory-title">
      <header className={styles.directoryTitle}><h2 id="directory-title">Participant directory</h2>
        {list.records.length > 0 && <span>{list.records.length} {list.records.length === 1 ? "assignment" : "assignments"} on this page</span>}
      </header>
      <Form action={base} method="get" role="search" aria-label="Find participants" className={styles.form}>
        <HiddenField name="view" value="active-workforce"/>
        <div className={styles.searchRow}>
          <TextField className={styles.searchField} label="Search by name" name="search" type="search" placeholder="Participant name"
            defaultValue={filters.search ?? ""} maxLength={120} startContent={<Search size={17} aria-hidden="true"/>}/>
          <Button type="submit" className={styles.submit}>Search</Button>
        </div>
        <details className={styles.filters} open={advanced > 0}>
          <summary><SlidersHorizontal size={16} aria-hidden="true"/>Filters{advanced > 0 && <span>({advanced})</span>}<ChevronDown size={15} aria-hidden="true"/></summary>
          <div className={styles.fields}>{fields.map(field => <label key={field.name}>{field.label}
            <NativeSelect name={field.name} defaultValue={filters[field.name] ?? ""}>
              <option value="">{field.all}</option>
              {field.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </NativeSelect>
          </label>)}</div>
          {choices.truncated && <p>Filter choices are limited to the first 100 authorized jobs and managers.</p>}
          <Button type="submit" className={styles.apply}>Apply filters</Button>
        </details>
        {filtered && <Link className={styles.clear} href={resetHref}>Clear filters</Link>}
      </Form>
      {list.records.length ? <ul className={styles.results}>{list.records.map(worker => <AssignmentRow key={worker.id} worker={worker} href={href}/>)}</ul> :
        <div className={styles.empty}>
          <span className={styles.emptyIcon}><UsersRound size={28} aria-hidden="true"/></span>
          <h3>{filtered ? "No matching participants" : hasCursor ? "No more assignments" : "No workforce assignments yet"}</h3>
          <p>{filtered ? "Try another name or adjust your filters." : hasCursor ? "Return to the first page to review earlier assignments." : "Participants appear here when they have a job assignment in this scope."}</p>
          {!filtered && !hasCursor && registrationsHref && <Link href={registrationsHref}>View registered participants <ArrowRight size={15} aria-hidden="true"/></Link>}
        </div>}
      {(hasCursor || list.nextCursor) && <nav className={styles.pagination} aria-label="Workforce directory pages">
        {hasCursor && <Link href={href({ cursor: undefined })}>First page</Link>}
        {list.nextCursor && <Link href={href({ cursor: list.nextCursor })}>Next page <ArrowRight size={15} aria-hidden="true"/></Link>}
      </nav>}
    </section>
  </section>;
}
