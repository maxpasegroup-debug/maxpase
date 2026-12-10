import type { ReactNode } from "react";
import { CalendarDays, CheckCheck, ListChecks } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { ParticipantNav } from "@client/app/app/nicejobs/participant-nav";
import { EmployeeCommand } from "@client/app/app/nicejobs/employee-form";
import { formatUserTime, timezoneLabel } from "@client/lib/timezone";
import type { employeeService } from "@server/services/nicejobs/employee";
import styles from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";

type Day = Awaited<ReturnType<typeof employeeService.day>>;
type Work = Awaited<ReturnType<typeof employeeService.work>>;
type Task = Day["tasks"][number] & { isLevelTraining?: boolean };
type Command = (operation: string, data?: Record<string, unknown>) => Record<string, unknown>;
type WorkProps = { day: Day; realm: string; command: Command };
type Destination = (view: string, fields?: Record<string, string>) => string;
const statusLabels = { IN_PROGRESS: "In progress", TODO: "To do", BLOCKED: "Blocked", BACKLOG: "Backlog", COMPLETED: "Completed", CANCELLED: "Cancelled" };
const filters = { all: "All work", today: "Today", pending: "Pending", level: "Practical training", overdue: "Overdue", completed: "Completed" };

function TaskCard({ task, day, realm, command, href, priority }: WorkProps & { task: Task; href: Destination; priority?: boolean }) {
  const canUpdate = day.canPerform && (task.status === "TODO" || task.status === "IN_PROGRESS");
  return <article id={"task-" + task.id} className={[styles.requirement, priority && layout.priority].filter(Boolean).join(" ")}>
    <div className={layout.meta}>
      <span className={styles.badge + " " + layout.state} data-status={task.status}>{statusLabels[task.status]}</span>
      <span className={styles.secondary}>{task.priority.toLowerCase()} priority</span>
      {task.isLevelTraining && <span className={styles.badge}>Practical training</span>}
    </div>
    <h3>{task.title}</h3>
    <p className={styles.evidence}>{task.description || "No instructions provided."}</p>
    <div className={layout.meta}><span className={styles.secondary}>{task.dueDate ? "Due " + formatUserTime(task.dueDate, day.timezone) : "No deadline"}</span>
      {task.evidenceRequired && <span className={styles.secondary}>Completion evidence required</span>}
      <Anchor href={href("work-sops", { type: "TASK", resourceId: task.id })}>Related SOP</Anchor>
    </div>
    {canUpdate && <Disclosure title={task.status === "TODO" ? "Start or complete task" : "Complete task"}>
      <div className={layout.stack}>
        {task.status === "TODO" && <EmployeeCommand realm={realm} label="Start task" command={command("TASK_STATE", { taskId: task.id, revision: task.revision, to: "IN_PROGRESS" })}/>}
        <EmployeeCommand realm={realm} label="Complete task" command={command("TASK_STATE", { taskId: task.id, revision: task.revision, to: "COMPLETED" })}
          fields={[{ name: "evidence", label: "Completion evidence", type: "textarea", required: task.evidenceRequired }]}/>
      </div>
    </Disclosure>}
  </article>;
}

export function WorkDayRecord({ day, realm, command }: WorkProps) {
  return <>
    <section className={styles.panel}><h2>Completed today</h2>
      {day.canReadTasks && day.completed.length ? <ul>{day.completed.map(task => <li key={task.id}>{task.title}</li>)}</ul>
        : <p className={styles.emptyLine}>{day.canReadTasks ? "No completed tasks recorded today." : "Task access is not authorized."}</p>}
    </section>
    <section className={styles.panel} id="my-blockers"><h2>Open blockers</h2>
      {day.canBlock && day.blockers.map(row => <article key={row.id} className={styles.attempt}><h3>{row.reason || "Blocker"}</h3><p>{row.description}</p>
        <p className={styles.secondary}>{formatUserTime(row.createdAt, day.timezone)} · Waiting for manager review</p></article>)}
      {(!day.canBlock || !day.blockers.length) && <p className={styles.emptyLine}>{day.canBlock ? "No open blockers in this work window." : "Blocker access is not authorized."}</p>}
      {day.canBlock && <Disclosure title="Report a blocker"><EmployeeCommand realm={realm} label="Report blocker" command={command("BLOCKER")} fields={[
        { name: "taskId", label: "Related task (optional)", type: "select", choices: day.tasks.map(t => ({ id: t.id, name: t.title })) },
        { name: "reason", label: "Reason", type: "textarea", required: true },
        { name: "description", label: "What is blocking you?", type: "textarea", required: true },
      ]}/></Disclosure>}
    </section>
  </>;
}

function DailyReport({ day, realm, command }: WorkProps) {
  const latest = day.reports.find(r => r.reportDate === day.date);
  if (!day.canReport) return <section id="my-reports" className={styles.empty}><h2>Daily report unavailable</h2><p>Daily reporting is not authorized for this assignment.</p></section>;
  return <>
    <section id="my-reports" className={styles.panel}>
      <div className={styles.titleRow}><h2>Today’s report</h2><span className={styles.badge + " " + layout.state} data-status={latest ? "COMPLETED" : "PENDING"}>{latest ? "Submitted" : "Pending"}</span></div>
      <p className={styles.secondary}>{day.date} · {timezoneLabel(day.timezone)}{latest && " · Revision " + latest.revision}</p>
      <dl className={styles.metrics + " " + layout.metrics}><div><dt>Completed today</dt><dd>{day.totals?.completed ?? "Unavailable"}</dd></div>
        <div><dt>Pending tasks</dt><dd>{day.totals?.pending ?? "Unavailable"}</dd></div>
        <div><dt>Open blockers in view</dt><dd>{day.canBlock ? day.blockers.length : "Unavailable"}</dd></div></dl>
      <EmployeeCommand realm={realm} label={latest ? "Correct today's report" : "Submit today's report"}
        command={command("DAILY_REPORT", { reportDate: day.date, ...(latest && { supersedesId: latest.id }) })}
        fields={[{ name: "notes", label: "Work notes (optional)", type: "textarea", value: latest?.notes ?? undefined },
          ...(latest ? [{ name: "correctionReason", label: "Correction reason", type: "textarea" as const, required: true }] : [])]}/>
    </section>
    <section className={styles.panel}><h2>Recent reports</h2>
      {!day.reports.length && <p className={styles.emptyLine}>Your submitted reports and corrections will appear here.</p>}
      {day.reports.map(report => {
        const snapshot = report.operationalSnapshot ? JSON.parse(report.operationalSnapshot) : null;
        return <article className={styles.attempt} key={report.id}><div className={layout.meta}><h3>{report.reportDate}</h3><span className={styles.badge}>Revision {report.revision}</span></div>
          <p className={styles.evidence}>{report.notes || "No notes recorded."}</p><p className={styles.secondary}>Submitted {formatUserTime(report.submittedAt, day.timezone)}</p>
          {snapshot && <p>{snapshot.status === "AVAILABLE" ? [snapshot.leadsWorked + " leads worked", snapshot.contactsRecorded + " contacts recorded", snapshot.followupsCompleted + " follow-ups completed", snapshot.followupsPending + " pending at submission"].join(" · ") : "Lead source " + snapshot.status.replaceAll("_", " ").toLowerCase()}</p>}
        </article>;
      })}
    </section>
  </>;
}

function WorkResources({ day, href }: { day: Day; href: Destination }) {
  const counts = day.leads.counts;
  return <>
    <section className={styles.panel}><h2>Lead work</h2>{counts ? <><p>{counts.assigned} assigned leads · {counts.today} follow-ups today · {counts.overdue} overdue</p>
      <div className={layout.meta}><Anchor href={href("my-leads")}>My leads</Anchor><Anchor href={href("my-followups")}>My follow-ups</Anchor>
        <Anchor href={href("worker-reports")}>My reports</Anchor><Anchor href={href("my-day") + "#my-blockers"}>My blockers</Anchor></div>
      {day.leads.overdue.length > 0 && <ul>{day.leads.overdue.map(row => <li key={row.id}><Anchor href={href("lead-detail", { leadId: row.leadId })}>{row.lead.name}</Anchor> · {row.purpose} · {formatUserTime(row.scheduledAt, day.timezone)}</li>)}</ul>}</>
      : <p className={styles.emptyLine}>{day.leads.status === "NOT_CONFIGURED" ? "Lead work is not configured for this assignment." : "Lead access is not authorized."}</p>}</section>
    <section className={styles.panel}><h2>Knowledge and messages</h2>{day.knowledge.map(source => <div key={source.kind}>
      <Anchor href={href(source.kind === "SOP" ? "worker-sops" : source.kind === "RESOURCE" ? "worker-resources" : "worker-messages")}>{source.kind === "SOP" ? "Work instructions" : source.kind === "RESOURCE" ? "Resources" : "Messages"}</Anchor>
      <p className={styles.secondary}>{source.status === "NOT_AUTHORIZED" ? "Source access is not authorized." : (source.kind === "COMMUNICATION" ? source.unread + " unread · " : "") + source.pendingAcknowledgements + " acknowledgements pending"}</p>
      {source.records.length > 0 && <ul>{source.records.map(row => <li key={row.id}><Anchor href={href("knowledge-detail", { versionId: row.id, kind: source.kind })}>{row.title} · v{row.number}</Anchor></li>)}</ul>}
    </div>)}</section>
  </>;
}

export function WorkerActivity({ view, day, work, realm, command, base, workView = "all", search = "", cursor, children }: WorkProps & {
  view: string; work: Work | null; base: string; workView?: string; search?: string; cursor?: string; children?: ReactNode;
}) {
  const href: Destination = (dest, fields) => base + "?" + new URLSearchParams({ view: dest, workspaceId: day.assignment.id, ...fields });
  const workHref = (filter: string, term: string, after?: string) => href("my-work", { workView: filter, ...(term && { search: term }), ...(after && { cursor: after }) });
  const card = (task: Task, priority = false) => <TaskCard key={task.id} task={task} priority={priority} {...{ day, realm, command, href }}/>;
  const isDay = view === "my-day", isReport = view === "worker-reports";
  const report = day.reports.find(row => row.reportDate === day.date);
  return <section className={styles.page + " " + layout.surface}>
    <header className={styles.heading}><h1>{isDay ? "My Day" : isReport ? "Daily reports" : "My Work"}</h1>
      <p>{day.assignment.name} · {day.assignment.title}</p><p className={styles.secondary}>{day.assignment.company} · {day.assignment.division}</p></header>
    <ParticipantNav base={base} view={view} workspaceId={day.assignment.id}/>
    {isDay && <>
      <div className={layout.meta}><CalendarDays size={18} aria-hidden="true"/><strong>{day.date} · {timezoneLabel(day.timezone)}</strong>
        <span className={styles.secondary}>Manager · {day.assignment.manager ?? "Not assigned"}</span></div>
      {day.totals && <dl className={styles.metrics + " " + layout.metrics} aria-label="Task summary">
        <div><dt>Pending tasks</dt><dd><Anchor aria-label={"Pending tasks · " + day.totals.pending} href={workHref("pending", "")}>{day.totals.pending}</Anchor></dd></div>
        <div><dt>Due today</dt><dd><Anchor aria-label={"Tasks due today · " + day.totals.today} href={workHref("today", "")}>{day.totals.today}</Anchor></dd></div>
        <div><dt>Overdue</dt><dd><Anchor aria-label={"Overdue tasks · " + day.totals.overdue} href={workHref("overdue", "")}>{day.totals.overdue}</Anchor></dd></div>
      </dl>}
      <section className={styles.group}><h2>Priority task</h2>{day.canReadTasks && day.tasks[0] ? card(day.tasks[0], true) :
        <div className={styles.empty}><CheckCheck aria-hidden="true"/><p>{!day.canReadTasks ? "Task access is not authorized." : day.totals?.assigned ? "No pending work." : "No work assigned yet."}</p></div>}</section>
      <div className={layout.meta}>{day.canReport && <Anchor href={href("worker-reports")}>{report ? "Review today’s report" : "Write today’s report"}</Anchor>}
        {day.canBlock && <Anchor href={href("my-day") + "#my-blockers"}>Open blockers ({day.blockers.length})</Anchor>}</div>
      {day.canReadTasks && day.tasks.length > 1 && <section className={styles.group}><h2>Other pending tasks</h2>{day.tasks.slice(1).map(task => card(task))}</section>}
      <Anchor href={workHref("all", "")}>View all my work</Anchor>
    </>}
    {work && <>
      <Form method="get" action={base} className={styles.filters}><HiddenField name="view" value="my-work"/><HiddenField name="workspaceId" value={day.assignment.id}/><HiddenField name="workView" value={workView}/>
        <TextField label="Search task titles" name="search" defaultValue={search} maxLength={120}/><div className={styles.actions}><Button type="submit" color="primary">Search work</Button>{(search || workView !== "all") && <Anchor href={workHref("all", "")}>Clear filters</Anchor>}</div></Form>
      <nav className={layout.toolbar} aria-label="Work filters">{Object.entries(filters).map(([key, label]) =>
        <Anchor key={key} href={workHref(key, search)} aria-current={key === workView ? "page" : undefined}>{label}</Anchor>)}</nav>
      {day.canReadTasks && Object.entries(statusLabels).map(([status, label]) => {
        const rows = work.records.filter(t => t.status === status);
        return rows.length > 0 && <section key={status} className={styles.group}><h2>{label} <span className={styles.badge}>{rows.length}</span></h2>{rows.map(task => card(task))}</section>;
      })}
      {(!day.canReadTasks || !work.records.length) && <div className={styles.empty}><ListChecks aria-hidden="true"/><h2>{!day.canReadTasks ? "Task access unavailable" : cursor ? "End of this work list" : search || workView !== "all" ? "No matching tasks" : "No work assigned yet"}</h2>
        <p>{!day.canReadTasks ? "Your assignment needs permission to read tasks." : cursor ? "Return to the first page to review earlier tasks." : search || workView !== "all" ? "Change the search or choose another work filter." : "Assigned jobs and practical training will appear here."}</p></div>}
      {(cursor || work.nextCursor) && <nav aria-label="Work pages" className={styles.pager}>{cursor && <Anchor href={workHref(workView, search)}>First page</Anchor>}
        {work.nextCursor && <Anchor href={workHref(workView, search, work.nextCursor)}>Next page</Anchor>}</nav>}
    </>}
    {(isDay || isReport) && <><DailyReport {...{ day, realm, command }}/><WorkDayRecord {...{ day, realm, command }}/></>}
    {isReport ? <section className={styles.panel}><h2>Progress and feedback</h2><p>Manager · {day.assignment.manager ?? "Not assigned"}</p>
      <div className={layout.meta}><Anchor href={href("worker-performance")}>Performance and improvement</Anchor><Anchor href={href("worker-messages")}>Messages</Anchor><Anchor href={href("worker-sops")}>Work instructions</Anchor></div></section> : <WorkResources day={day} href={href}/>}
    {children && <div className={layout.support + " " + layout.stack}>{children}</div>}
  </section>;
}
