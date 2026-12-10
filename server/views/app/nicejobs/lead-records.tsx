import type { ReactNode } from "react";
import type { employeeService } from "@server/services/nicejobs/employee";
import type { leadService } from "@server/services/nicejobs/leads";
import { leadSources } from "@server/services/nicejobs/lead-input";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { calendarDate } from "@client/lib/participant-calendar";
import { formatUserTime } from "@client/lib/timezone";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/lead-records.module.css";

export type Query = Record<string, string | string[] | undefined>;
export type Href = (updates: Record<string, string | undefined>) => string;
type List = Awaited<ReturnType<typeof leadService.list>>;
type Followups = Awaited<ReturnType<typeof leadService.followups>>;
type Day = Awaited<ReturnType<typeof employeeService.day>>;
type QueueProps = { base: string; query: Query; href: Href; openLead: (id: string, followup?: string) => string };

export const valueOf = (query: Query, key: string) => typeof query[key] === "string" ? query[key] : undefined;
export const leadLabel = (v: string) => v === v.toUpperCase() ? v.slice(0,1) + v.slice(1).toLowerCase().replaceAll("_", " ") : v;
export function LeadBadge({ value, text }: { value: string; text?: string }) {
  const urgent = ["CRITICAL", "MISSED"].includes(value);
  const attention = ["DUE", "HIGH"].includes(value);
  return <span className={s.badge + " " + styles.badge} data-status={value} data-tone={urgent ? "urgent" : attention ? "attention" : undefined}>{text ?? leadLabel(value)}</span>;
}
export function LeadTime({ date, timezone }: { date: Date; timezone: string }) {
  return <time dateTime={date.toISOString()}>{formatUserTime(date, timezone)}</time>;
}
export function QueryFields({ query, omit }: { query: Query; omit: string[] }) {
  return <>{Object.entries(query).map(([key, val]) => typeof val === "string" && val && !omit.includes(key)
    ? <HiddenField key={key} name={key} value={val}/> : null)}</>;
}
export function LeadPages({ href, query, next, field = "cursor", label, hash = "" }: {
  href: Href; query: Query; next?: string | null; field?: string; label: string; hash?: string;
}) {
  if (!query[field] && !next) return null;
  return <nav className={s.pager} aria-label={label + " pages"}>
    {query[field] && <Anchor href={href({ [field]: undefined }) + hash}>First page</Anchor>}
    {next && <Anchor href={href({ [field]: next }) + hash}>Next page</Anchor>}
  </nav>;
}

const queueLabels = [
  ["all", "All assigned"], ["today", "Follow-up today"], ["new", "Assigned today"], ["priority", "High or critical priority"],
  ["recent", "Contacted today"], ["attention", "Open leads"], ["available", "Available to claim"],
];
const filterKeys = ["search", "source", "status", "priority", "queue", "from", "until"];
export function AssignedFilters({ base, query, href, dateError }: Omit<QueueProps, "openLead"> & { dateError?: string }) {
  const get = (key: string) => valueOf(query, key);
  const advanced = ["source", "status", "priority", "from", "until"].some(k => get(k));
  const filtered = advanced || get("search") || (get("queue") && get("queue") !== "all");
  return <section className={s.panel}><h2>Find leads</h2>
    <Form action={base} method="get" className={styles.filters}>
      <QueryFields query={{ ...query, view: "my-leads" }} omit={[...filterKeys, "cursor"]}/>
      <div className={styles.fields}><TextField name="search" label="Lead name" defaultValue={get("search")} maxLength={200}/>
        <ChoiceField name="queue" label="Queue" defaultValue={get("queue") || "all"} options={queueLabels.map(([value,label]) => ({value,label}))}/></div>
      <Disclosure title="More filters" defaultOpen={advanced}><div className={styles.fields}>
        <ChoiceField name="source" label="Source" defaultValue={get("source") ?? ""} options={[{value:"",label:"All sources"}, ...leadSources.map(value => ({value,label:leadLabel(value)}))]}/>
        <ChoiceField name="priority" label="Priority" defaultValue={get("priority") ?? ""} options={[{value:"",label:"All priorities"}, ...["LOW","NORMAL","HIGH","CRITICAL"].map(value=>({value,label:leadLabel(value)}))]}/>
        <TextField name="status" label="Workflow state" maxLength={120} defaultValue={get("status")}/>
        <TextField name="from" type="date" label="Created from (UTC)" defaultValue={get("from")}/>
        <TextField name="until" type="date" label="Created before (UTC)" defaultValue={get("until")}/>
        {dateError && <Feedback tone="danger">{dateError}</Feedback>}
      </div></Disclosure>
      <div className={s.actions}><Button type="submit" color="primary">Filter leads</Button>
        {filtered && <Anchor href={href(Object.fromEntries([...filterKeys,"cursor"].map(k=>[k,undefined])))}>Clear filters</Anchor>}</div>
    </Form></section>;
}

export function AssignedLeads({ list, claim, ...props }: QueueProps & { list: List; claim: (row: List["records"][number]) => ReactNode }) {
  const available = props.query.queue === "available";
  return <><AssignedFilters {...props}/>
    <section className={s.group}><div className={s.titleRow}><h2>{available ? "Available to claim" : "Assigned leads"}</h2>
      <span className={s.secondary}>{list.records.length} on this page</span></div>
      {list.records.length ? <div className={styles.cards}>{list.records.map(row => <article key={row.id} className={s.panel}>
        <header><LeadBadge value={row.workflowInstance?.currentState.key ?? "Unavailable"}/><LeadBadge value={row.priority} text={leadLabel(row.priority) + " priority"}/></header>
        <h3>{available ? row.name : <Anchor href={props.openLead(row.id)}>{row.name}</Anchor>}</h3>
        <dl className={s.facts}><div><dt>Source</dt><dd>{leadLabel(row.source)}</dd></div><div><dt>Ownership</dt><dd>{row.currentWorkerAssignmentId ? "Assigned" : "Unassigned"}</dd></div>
          <div><dt>Updated</dt><dd><LeadTime date={row.updatedAt} timezone={list.timezone}/></dd></div></dl>
        {available && <Disclosure title="Claim this lead">{claim(row)}</Disclosure>}
      </article>)}</div> : <div className={s.empty}><h3>{props.query.cursor ? "End of this lead list" : available ? "No leads available to claim" : "No leads in this view"}</h3>
        <p>{props.query.cursor ? "Return to the first page to see earlier records." : "Try another queue or adjust the filters."}</p></div>}
      <LeadPages {...props} next={list.nextCursor} label="Lead"/>
    </section></>;
}

function CalendarPreview({ day, openLead, listed }: Pick<QueueProps,"openLead"> & { day: Day; listed: Set<string> }) {
  const other = (row: Day["leads"]["due"][number]) => !listed.has(row.id);
  const past = new Map(day.leads.overdue.filter(other).map(row => [row.id,row]));
  for (const row of day.leads.due.filter(other)) if (row.scheduledAt <= day.asOf) past.set(row.id,row);
  const groups = [
    { title:"Overdue", rows:[...past.values()].sort((a,b)=>a.scheduledAt.getTime()-b.scheduledAt.getTime()) },
    { title:"Later today", rows:day.leads.due.filter(row=>other(row) && !past.has(row.id)) },
    { title:"Upcoming", rows:day.leads.upcoming.filter(other) },
  ];
  if (!groups.some(group => group.rows.length)) return null;
  return <Disclosure title="More contacts on the calendar"><div className={layout.stack}>{groups.map(group => group.rows.length > 0 && <section key={group.title}>
    <h3>{group.title}</h3><ul>{group.rows.map(row => <li key={row.id}><Anchor href={openLead(row.leadId, row.id)}>{row.lead.name}</Anchor> · {row.purpose} · <LeadTime date={row.scheduledAt} timezone={day.timezone}/></li>)}</ul>
  </section>)}</div></Disclosure>;
}

export function FollowupQueue({ page, day, base, query, href, openLead }: QueueProps & { page: Followups; day: Day }) {
  const get = (key: string) => valueOf(query, key);
  const activeQueue = get("queue") ?? "all";
  const search = get("search");
  const localToday = calendarDate(day.asOf, page.timezone);
  const overdue = (row: Followups["records"][number]) => row.state === "DUE" || row.state === "MISSED";
  const groups = [
    { title:"Due and overdue", rows:page.records.filter(overdue) },
    { title:"Later today", rows:page.records.filter(row=>!overdue(row) && calendarDate(row.scheduledAt,page.timezone) === localToday) },
    { title:"Upcoming", rows:page.records.filter(row=>!overdue(row) && calendarDate(row.scheduledAt,page.timezone) !== localToday) },
  ];
  return <>{day.leads.counts ? <dl className={[s.metrics,layout.metrics,styles.summary].join(" ")} aria-label="Assignment schedule">
    <div><dt>Overdue contacts</dt><dd><Anchor href={href({queue:"attention",search:undefined,cursor:undefined})} aria-label={"Overdue contacts · " + day.leads.counts.overdue}>{day.leads.counts.overdue}</Anchor></dd></div>
    <div><dt>Scheduled today</dt><dd><Anchor href={href({queue:"today",search:undefined,cursor:undefined})} aria-label={"Scheduled today · " + day.leads.counts.today}>{day.leads.counts.today}</Anchor></dd></div></dl> :
    <div className={s.empty}><p>{day.leads.status === "NOT_CONFIGURED" ? "Lead work is not configured for this job." : "Your assignment’s lead summary is unavailable."}</p></div>}
    <Form method="get" action={base} className={s.filters}><QueryFields query={{...query,view:"my-followups"}} omit={["queue","search","cursor"]}/>
      <TextField name="search" label="Lead name" maxLength={200} defaultValue={search}/>
      <ChoiceField name="queue" label="Schedule" defaultValue={activeQueue} options={[{value:"all",label:"All scheduled"},{value:"today",label:"Today"},{value:"attention",label:"Overdue"}]}/>
      <div className={s.actions}><Button type="submit" color="primary">Filter follow-ups</Button>{(search || activeQueue !== "all") && <Anchor href={href({queue:undefined,search:undefined,cursor:undefined})}>Clear filters</Anchor>}</div></Form>
    {groups.map(group=>group.rows.length>0 && <section className={s.group} key={group.title}><h2>{group.title}</h2>
      <div className={styles.cards}>{group.rows.sort((a,b)=>a.scheduledAt.getTime()-b.scheduledAt.getTime()).map(row=>
        <article className={s.panel} key={row.id}><header><LeadBadge value={row.state} text={row.state === "MISSED" ? "Overdue" : row.state === "DUE" ? "Due today" : "Scheduled"}/>
          <span className={s.secondary}>{leadLabel(row.type)}</span></header><h3><Anchor href={openLead(row.leadId,row.id)}>{row.lead.name}</Anchor></h3>
          <p>{row.purpose}</p><p className={s.secondary}><LeadTime date={row.scheduledAt} timezone={page.timezone}/></p></article>)}</div></section>)}
    {!page.records.length && <div className={s.empty}><h2>{query.cursor ? "End of this queue" : search || activeQueue !== "all" ? "No matching follow-ups" : "No follow-ups scheduled"}</h2>
      <p>{query.cursor ? "Return to the first page to see earlier records." : search || activeQueue !== "all" ? "Change the lead name or schedule filter." : "Follow-ups scheduled for your assigned leads appear here."}</p></div>}
    <LeadPages {...{query,href}} next={page.nextCursor} label="Follow-up queue"/>
    {day.leads.counts && !search && activeQueue === "all" && !query.cursor && <CalendarPreview day={day} openLead={openLead} listed={new Set(page.records.map(row=>row.id))}/>}
  </>;
}
