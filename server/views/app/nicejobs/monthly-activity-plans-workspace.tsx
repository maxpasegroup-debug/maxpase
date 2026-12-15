import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Anchor } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { AdminRecordsTable } from "@client/components/ui/admin-records-table";
import { MonthlyTemplatePicker } from "@client/app/app/nicejobs/monthly-template-picker";
import { formatUserTime } from "@client/lib/timezone";
import styles from "@client/app/app/nicejobs/enrollments.module.css";
import peopleStyle from "@client/app/app/nicejobs/admin-people.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { MonthlyActivityForm } from "@client/app/app/nicejobs/monthly-activity-form";
import { employeeService } from "@server/services/nicejobs/employee";
import { monthlyActivityPlans } from "@server/services/nicejobs/monthly-activity-plans";
import { followingCalendarMonth } from "@server/services/nicejobs/monthly-target-history";
import { AccessError } from "@server/services/authorization/engine";

type Query = Record<string, string | string[] | undefined>;
export async function MonthlyActivityPlansWorkspace({ userId, base, realm, query }: { userId: string; base: string; realm: string; query: Query }) {
  const surface = [styles.page, layout.surface, realm === "jobs" && peopleStyle.monthly].filter(Boolean).join(" ");
  const filters = [styles.filters, realm === "jobs" && peopleStyle.monthFilter].filter(Boolean).join(" ");
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const scope = { companyId: value("companyId"), divisionId: value("divisionId") };
  const view = "monthly-activity-plans", assignmentId = value("assignmentId"), month = value("month") ?? new Date().toISOString().slice(0,7);
  const search = value("search"), cursor = value("cursor");
  const href = (fields: Query, destination = view) => {
    const path = new URL(niceJobsControlHref(base, destination, query), "https://nicejobs.local");
    for (const [key, val] of Object.entries(fields)) {
      for (const entry of Array.isArray(val) ? val : [val]) if (entry) path.searchParams.append(key, entry);
    }
    return path.pathname + path.search;
  };
  const formScope = <><HiddenField name="view" value={view}/>{Object.entries(scope).map(([key, val]) => val && <HiddenField key={key} name={key} value={val}/>)}</>;
  const directory = { search, cursor };
  const directoryFields = <>{search && <HiddenField name="search" value={search}/>} {cursor && <HiddenField name="cursor" value={cursor}/>}</>;
  if (!assignmentId) {
    const people = await employeeService.workforce(userId, { ...scope, status: "ACTIVE", search, after: cursor });
    return <section className={surface}><header className={styles.heading}><h1>Monthly activity plans</h1>
      <p>Choose an active assignment to plan recurring work or review a participant’s month.</p></header>
      <Form method="get" action={base} className={filters}>{formScope}<HiddenField name="month" value={month}/>
        <TextField name="search" defaultValue={search} label="Participant name" maxLength={120}/>
        <div className={styles.actions}><Button type="submit" color="primary">Search assignments</Button>{search && <Anchor href={href({ month })}>Clear search</Anchor>}</div></Form>
      {people.records.length ? <AdminRecordsTable className={styles.table} label="Active assignments" columns={["Participant", "Job", "Business area", "Plan"]}
        rows={people.records.map(row => ({ key: row.id, sortValues: [row.name, row.title, row.division, row.name],
          cells: [row.name, row.title, row.division, <Anchor key="plan" aria-label={"Open plan for " + row.name} href={href({ ...directory, assignmentId: row.id, month })}>Open plan</Anchor>] }))}/> :
        <section className={styles.empty}><h2>{cursor ? "End of the assignment list" : search ? "No matching assignments" : "No active assignments"}</h2>
          <p>{cursor ? "Return to the first page to see earlier assignments." : search ? "Try another participant name or clear the search." : "Active assignments in your authorized business areas will appear here."}</p></section>}
      {(cursor || people.nextCursor) && <nav className={styles.pager} aria-label="Assignment pages">{cursor && <Anchor href={href({ search, month })}>First page</Anchor>}
        {people.nextCursor && <Anchor href={href({ search, cursor: people.nextCursor, month })}>Next page</Anchor>}</nav>}
    </section>;
  }
  const selected = Array.isArray(query.templateId) ? query.templateId : value("templateId") ? [value("templateId")!] : [];
  const data = await monthlyActivityPlans.overview(userId, assignmentId, month, selected);
  if ((scope.divisionId && data.assignment.divisionId !== scope.divisionId) || (scope.companyId && scope.companyId !== data.assignment.companyId)) throw new AccessError("Plan scope unavailable");
  const common = { assignmentId, month };
  const templateFields = (row?: typeof data.choices[number]) => <>
    <TextField name="title" label="Activity title" defaultValue={row?.title} isRequired maxLength={200}/>
    <TextAreaField name="description" label="Instructions" defaultValue={row?.description ?? ""} maxLength={4000}/>
    <ChoiceField label="Frequency" name="frequency" defaultValue={row?.frequency ?? "DAILY"} options={[{value:"DAILY",label:"Daily"},{value:"WEEKLY",label:"Weekly"}]}/>
    <ChoiceField label="Weekly activity day" name="weekday" defaultValue={String(row?.weekday ?? 1)} options={["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((name,index) => ({value:String(index),label:name}))}/>
    <Checkbox name="evidenceRequired" value="on" defaultSelected={row?.evidenceRequired}>Require completion evidence</Checkbox></>;
  const statusOf = (row: typeof data.schedule[number]) => row.task?.status ?? (row.expired ? "DATE_PASSED" : "TO_GENERATE");
  const statusLabel = (status: string) => status === "TODO" ? "To do" : status[0] + status.slice(1).toLowerCase().replaceAll("_", " ");
  const scheduleStatuses = [...new Set(data.schedule.map(statusOf))];
  const scheduleStatus = value("scheduleStatus") ?? "";
  const filtered = data.schedule.filter(row => !scheduleStatus || statusOf(row) === scheduleStatus);
  const pageSize = 20, pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requested = Number(value("schedulePage"));
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pageCount)) : 1;
  const detailFields = { ...directory, ...common, templateId: data.status ? undefined : selected };
  const monthTitle = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T00:00:00Z"));
  const assigned = data.schedule.filter(row => row.task);
  const eligible = data.schedule.filter(row => !row.task && !row.expired).length;
  const badge = (status: string) => <span className={styles.badge + " " + layout.state} data-status={status}>{statusLabel(status)}</span>;
  return <section className={surface}>
    <AdminNavLink back href={href({ ...directory, month })}>Back to assignments</AdminNavLink>
    <header className={styles.heading}><h1>Monthly activity plan</h1><p>{data.assignment.name} · {data.assignment.title}</p></header>
    <Form method="get" action={base} className={filters}>{formScope}{directoryFields}<HiddenField name="assignmentId" value={assignmentId}/>
      <TextField label={"Calendar month (" + data.timezone + ")"} type="month" name="month" isRequired defaultValue={month}/>
      <div className={styles.actions}><Button type="submit" color="primary">Open month</Button></div></Form>
    <section className={styles.group}><div className={styles.titleRow}><h2>{monthTitle}</h2>{badge(data.status ?? "PREVIEW")}</div>
      <dl className={[styles.metrics, layout.metrics, realm === "jobs" && peopleStyle.monthMetrics].filter(Boolean).join(" ")}><div><dt>Scheduled activities</dt><dd>{data.schedule.length}</dd></div>
        <div><dt>Assigned tasks</dt><dd>{assigned.length}</dd></div><div><dt>Completed tasks</dt><dd>{assigned.filter(row => row.task?.status === "COMPLETED").length}</dd></div>
        {data.status && data.reportDays !== null && <div><dt>Days reported</dt><dd>{data.reportDays}</dd></div>}</dl>
    </section>
    {!data.status && <section className={styles.panel}><h2>Plan this month</h2>{data.choices.length ?
      <Form key={selected.join("/")} method="get" action={base} className={layout.stack}>{formScope}{directoryFields}
        <HiddenField name="assignmentId" value={assignmentId}/><HiddenField name="month" value={month}/>
        <MonthlyTemplatePicker selected={selected} choices={data.choices.map(({ id, title, frequency }) => ({ id, title, frequency }))}/>
        <div className={styles.actions}><Button type="submit" color="primary">Preview schedule</Button></div></Form> :
      <p>Create an activity in <Anchor href="#activity-templates">Manage reusable templates</Anchor> to preview this month.</p>}</section>}
    {eligible > 0 && data.status !== "CLOSED" && <section className={styles.panel}><h2>Generate tasks</h2>
      <p>{eligible} scheduled {eligible === 1 ? "activity is" : "activities are"} ready to assign.</p>
      <MonthlyActivityForm realm={realm} command={{ ...common, operation: "GENERATE", templateIds: data.items.map(row => row.id), preview: data.preview }} label="Generate scheduled tasks"/></section>}
    {data.status && <section className={styles.panel}><h2>Month-end review</h2>
      <Anchor href={href({ assignmentId }, "worker-detail")}>Review daily reports and goals</Anchor>
      {data.canClose && <MonthlyActivityForm realm={realm} command={{ ...common, operation: "CLOSE" }} label="Close month">
        <TextAreaField name="reason" label="Month-end review" isRequired minLength={3} maxLength={800}/></MonthlyActivityForm>}
      {data.status === "CLOSED" && <>{data.closedAt && <p className={styles.secondary}>Closed {formatUserTime(data.closedAt, data.timezone)}</p>}
        {data.note && <p className={styles.evidence}>{data.note}</p>}
        {data.canRollover && <MonthlyActivityForm realm={realm} command={{ ...common, operation: "ROLLOVER" }} label="Carry templates into next month"/>}
        <Anchor href={href({ ...directory, assignmentId, month: followingCalendarMonth(month) })}>Open next month</Anchor></>}
    </section>}
    <section className={styles.group}><h2>Activity schedule</h2>
      {data.schedule.length > 0 && <Form method="get" action={base} className={filters}>{formScope}{directoryFields}
        <HiddenField name="assignmentId" value={assignmentId}/><HiddenField name="month" value={month}/>
        {!data.status && selected.map(id => <HiddenField key={id} name="templateId" value={id}/>)}
        <ChoiceField name="scheduleStatus" label="Task status" defaultValue={scheduleStatus} options={[{ value: "", label: "All statuses" }, ...scheduleStatuses.map(status => ({ value: status, label: statusLabel(status) }))]}/>
        <div className={styles.actions}><Button type="submit">Filter schedule</Button>{scheduleStatus && <Anchor href={href(detailFields)}>Clear filter</Anchor>}</div></Form>}
      {filtered.length ? <AdminRecordsTable className={styles.table} label="Monthly activity schedule" columns={["Due date (" + data.timezone + ")", "Activity", "Task status"]}
        rows={filtered.slice((page - 1) * pageSize, page * pageSize).map((row, i) => ({ key: row.task?.id ?? String((page - 1) * pageSize + i),
          sortValues: [row.date, row.title, statusLabel(statusOf(row))], cells: [row.date, row.title, badge(statusOf(row))] }))}/> :
        <div className={styles.empty}><h3>{scheduleStatus ? "No activities match this status" : "No scheduled activities"}</h3>
          <p>{scheduleStatus ? "Clear the filter to see the full schedule." : data.status || data.items.length ? "There are no scheduled dates for this plan in the selected month." : "Select activity templates and preview their dates here."}</p></div>}
      {pageCount > 1 && <nav className={styles.pager} aria-label="Schedule pages">{page > 1 && <Anchor href={href({ ...detailFields, scheduleStatus, schedulePage: String(page - 1) })}>Previous page</Anchor>}
        <span>Page {page} of {pageCount}</span>{page < pageCount && <Anchor href={href({ ...detailFields, scheduleStatus, schedulePage: String(page + 1) })}>Next page</Anchor>}</nav>}
    </section>
    <section id="activity-templates" className={styles.panel}><Disclosure title="Manage reusable templates"><div className={layout.stack}>
      <h3>New activity template</h3><MonthlyActivityForm realm={realm} command={{ ...common, operation: "TEMPLATE" }} label="Create activity template">{templateFields()}</MonthlyActivityForm>
      {data.choices.map(row => <Disclosure key={row.id} title={"Edit " + row.title}><MonthlyActivityForm realm={realm} command={{ ...common, operation: "TEMPLATE", templateId: row.id, revision: row.revision }} label="Update activity template">{templateFields(row)}</MonthlyActivityForm></Disclosure>)}
    </div></Disclosure></section>
    <section className={styles.panel}><h2>Plan history</h2>{data.history.length ? <ul>{data.history.map(row =>
      <li key={row.month}><Anchor href={href({ ...directory, assignmentId, month: row.month })}>{row.month}</Anchor> {badge(row.status)}</li>)}</ul> : <p className={styles.emptyLine}>Saved monthly plans will appear here.</p>}</section>
  </section>;
}
