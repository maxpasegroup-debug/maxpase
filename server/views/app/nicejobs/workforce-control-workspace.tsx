import { AdminWorkQueue } from "./admin-work-queue";
import styles from "./admin-operations.module.css";
import { WorkforceControlNav } from "@client/app/app/nicejobs/workforce-control-nav";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Disclosure } from "@client/components/ui/disclosure";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { randomUUID } from "node:crypto";
import { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import { niceJobsAutomationControl } from "@server/services/nicejobs/automation-control";
import { workforceExceptions } from "@server/services/nicejobs/workforce-exceptions";
import { AccessError } from "@server/services/authorization/engine";
import { ZodError } from "zod";
import { AutomationDraftForm, AutomationScheduleForm, WorkforceCommandForm } from "@client/app/app/nicejobs/workforce-control-form";
import { DirectoryEmpty } from "./admin-directory-results";
import { ReportTable } from "./report-table";
import reports from "./analytics.module.css";
import { ManagerQueue } from "@client/app/app/nicejobs/manager-queue";

export const workforceControlViews = ["workforce-command", "automation-workflows", "automation-detail", "automation-runs", "workforce-exceptions"];
const utcTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const statusLabel = (value: string) => value[0] + value.slice(1).toLowerCase().replaceAll("_", " ");
const tabs = [["workforce-command", "Needs attention"], ["workforce-exceptions", "Exceptions"], ["automation-workflows", "Workflows"], ["automation-runs", "Executions"]];

export async function WorkforceControlWorkspace({ userId, realm, base, query, adminViews }: { adminViews?: string[]; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = value("view") ?? "workforce-command";
  const admin = realm === "jobs" && adminViews !== undefined;
  const pageClass = admin ? styles.page + " " + reports.page : "nj-workspace nj-command";
  const filtersClass = admin ? styles.filters : "nj-filters";
  const panelClass = admin ? styles.panel : undefined;
  const badge = (status: string) => admin ? <span className={styles.badge}>{statusLabel(status)}</span> : statusLabel(status);
  const route = (url: string) => {
    const target = new URL(url, "http://nicejobs.local");
    if (target.pathname === "/app/nicejobs") {
      target.pathname = base;
      if (value("companyId")) target.searchParams.set("companyId", value("companyId")!);
    }
    return target.pathname + target.search + target.hash;
  };
  const scopeFields = (division = false) => <>{["companyId", ...(division ? ["divisionId"] : [])].map(key => value(key) && <HiddenField key={key} name={key} value={value(key)} />)}</>;
  const href = (changes: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const key of ["view", "companyId", "divisionId", "status", "cursor", "ruleId", "exceptionId"]) if (value(key)) p.set(key, value(key)!); for (const [key, val] of Object.entries(changes)) { if (val) p.set(key, val); else p.delete(key); } return base + "?" + p.toString(); };
  const commandLink = (kind: string) => href({ view: kind, cursor: undefined, ruleId: undefined, exceptionId: undefined, status: undefined });
  try {
    const nav = adminViews ? null : <WorkforceControlNav current={view === "automation-detail" ? "automation-workflows" : view}
      tabs={tabs.map(([id, label]) => ({ id, label, href: commandLink(id) }))}/>;
    if (view === "workforce-command") {
      if (admin) return await AdminWorkQueue({ userId, base, query, views: adminViews });
      const data = await workforceCommandCenter.overview(userId, { ...(value("divisionId") ? { divisionId: value("divisionId") } : {}) });
      return <section className="nj-workspace nj-command"><header><h1>Needs attention</h1><p>Review pending decisions and overdue work for {data.company}.</p><small>Updated <time dateTime={data.asOf.toISOString()}>{utcTime.format(data.asOf)} UTC</time></small></header>{nav}<Form method="get" action={base} className="nj-filters"><HiddenField name="view" value={view} />{scopeFields()}<ChoiceField name="divisionId" defaultValue={value("divisionId") ?? ""} label="Division"
      options={[{ value: "", label: "All authorized divisions" }, ...data.divisions.map(d => ({ value: d.id, label: d.name }))]} /><Button type="submit" color="primary" className="button">Apply division</Button></Form><ManagerQueue queue={data.managerQueue} route={route}/><section><h2>Work needing review</h2><div className="nj-command-metrics">{data.metrics.filter(m => !["workers", "active"].includes(m.key)).map(m => <div key={m.key} className="nj-command-metric"><span>{m.label}</span><strong>{m.state === "AVAILABLE" ? m.value : m.state === "NOT_CONFIGURED" ? "Not configured" : "Not authorized"}</strong>{m.state === "AVAILABLE" && m.href && <Link href={route(m.href)}>Open records</Link>}</div>)}</div></section><section><h2>Next actions</h2>{data.items.length ? <ul className="nj-command-items">{data.items.map(item => <li key={item.kind + item.id}><Link href={route(item.href)}>{item.title}</Link><span>{item.detail}{item.dueAt ? " / " + utcTime.format(item.dueAt) + " UTC" : ""}</span></li>)}</ul> : <p>No overdue items in the selected divisions.</p>}</section><section><h2>Workforce</h2><div className="nj-command-metrics">{data.metrics.filter(m => ["workers", "active"].includes(m.key)).map(m => <div key={m.key} className="nj-command-metric"><span>{m.label}</span><strong>{m.state === "AVAILABLE" ? m.value : "Not authorized"}</strong>{m.state === "AVAILABLE" && m.href && <Link href={route(m.href)}>Open workforce</Link>}</div>)}</div></section><p>Automatic scheduler: {data.scheduler.replaceAll("_", " ")}. Payment provider: {data.payoutProvider.replaceAll("_", " ")}.</p></section>;
    }
    if (view === "automation-workflows") {
      const list = await niceJobsAutomationControl.list(userId, { ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), ...(value("status") ? { status: value("status") } : {}), ...(value("cursor") ? { after: value("cursor") } : {}) });
      const opts = await niceJobsAutomationControl.options(userId, value("divisionId"));
      return <section className={pageClass}><header><h1>Reviewed workflows</h1><p>Review workflow versions, approvals and schedules for your divisions.</p></header>{nav}<Form method="get" action={base} className={filtersClass}><HiddenField name="view" value={view} />{scopeFields()}<ChoiceField name="divisionId" defaultValue={value("divisionId") ?? ""} label="Division"
      options={[{ value: "", label: "All authorized" }, ...list.divisions.map(d => ({ value: d.id, label: d.name }))]} /><ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
      options={[{ value: "", label: "All" }, ...["DRAFT", "REVIEW", "PUBLISHED", "PAUSED", "ARCHIVED"].map(s => ({ value: s, label: statusLabel(s) }))]} /><Button type="submit" color="primary" className="button">Apply filters</Button>{value("status") && <Link href={href({status:undefined,cursor:undefined})}>Clear filter</Link>}</Form><p>Automatic scheduling: not configured. Authorized operators may process recorded jobs explicitly.</p>{admin && list.records.length > 0 ? <section className={reports.panel}><h2>Workflows</h2>
        <ReportTable label="Workflows" columns={["Workflow", "Status", "Trigger", "Latest version"]} rows={list.records.map(row => ({
          key: row.id, cells: [<Link href={href({ view: "automation-detail", ruleId: row.id, cursor: undefined })}>{row.name}</Link>,
            badge(row.status), statusLabel(row.trigger), row.latest?.number ?? "Not recorded"],
        }))}/></section> : <ul className="nj-command-items">{list.records.map(r => <li key={r.id}><Link href={href({ view: "automation-detail", ruleId: r.id, cursor: undefined })}>{r.name}</Link><span>{r.status} / {r.trigger.replaceAll("_", " ")} / version {r.latest?.number ?? "Not recorded"}</span></li>)}</ul>}{!list.records.length && <DirectoryEmpty>{list.divisions.length ? "No workflows match this view." : "Workflow access is restricted in this scope."}</DirectoryEmpty>}{list.nextCursor && <Link href={href({ cursor: list.nextCursor })}>Next page</Link>}{opts.divisions.length > 0 && <Disclosure title="Create workflow draft">{!value("divisionId") && <p>Select a division above to load its authorized recipients.</p>}{opts.truncated && <p>Choices are limited to the first 50 records. Narrow the division if needed.</p>}<AutomationDraftForm realm={realm} divisions={opts.divisions} selectedDivision={value("divisionId")} recipients={opts.recipients} requestKey={randomUUID()} /></Disclosure>}</section>;
    }
    if (view === "automation-detail") {
      if (!value("ruleId")) throw new AccessError("Workflow unavailable");
      const data = await niceJobsAutomationControl.detail(userId, value("ruleId")!, value("cursor"));
      const latest = data.versions[0];
      const versionOptions = data.canManage && !["ARCHIVED", "DRAFT", "REVIEW"].includes(data.rule.status) && !["DRAFT", "REVIEW"].includes(latest?.status ?? "") ? await niceJobsAutomationControl.options(userId, data.rule.divisionId) : null;
      const op = (operation: string) => ({ operation, ruleId: data.rule.id, expectedVersion: data.rule.version });
      return <section className={pageClass}><header>{!admin && <p>Nice Jobs / Automation</p>}<h1>{data.rule.name}</h1>
        {admin ? <p className={styles.meta}>{badge(data.rule.status)}<span>{statusLabel(data.rule.trigger)} → {statusLabel(data.rule.action)}</span></p>
          : <p>{data.rule.status} / {data.rule.trigger.replaceAll("_", " ")} / {data.rule.action.replaceAll("_", " ")}</p>}</header>{nav}<Link href={commandLink("automation-workflows")}>Back to workflows</Link><p>{data.rule.description || "No description recorded."}</p><section className={panelClass}><h2>Published and draft versions</h2><ul>{data.versions.map(v => <li key={v.id}>Version {v.number} / {v.status}{v.publishedAt ? " / Published " + v.publishedAt.toISOString() : ""}{v.definition && <p>{v.definition.trigger.replaceAll("_", " ")} → {v.definition.action.replaceAll("_", " ")} / minimum age {v.definition.condition.minimumAgeMinutes} minutes</p>}</li>)}</ul>{versionOptions && <Disclosure title="Create new draft version"><AutomationDraftForm realm={realm} divisions={versionOptions.divisions} selectedDivision={data.rule.divisionId} recipients={versionOptions.recipients} requestKey={randomUUID()} ruleId={data.rule.id} expectedVersion={data.rule.version} initial={{ name: data.rule.name, description: data.rule.description, trigger: data.rule.trigger }} /></Disclosure>}{data.canManage && latest?.status === "DRAFT" && <Disclosure title="Submit for independent review"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={op("SUBMIT")} label="Submit draft" /></Disclosure>}{data.canReview && latest?.status === "REVIEW" && <Disclosure title="Publish reviewed workflow"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={op("PUBLISH")} label="Publish workflow" /></Disclosure>}{data.canManage && data.rule.status === "PUBLISHED" && <Disclosure title="Pause workflow"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={op("PAUSE")} label="Pause workflow" /></Disclosure>}{data.canManage && data.rule.status === "PAUSED" && <Disclosure title="Resume workflow"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={op("RESUME")} label="Resume workflow" /></Disclosure>}{data.canManage && data.rule.status !== "ARCHIVED" && <Disclosure title="Archive workflow"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={op("ARCHIVE")} label="Archive workflow" /></Disclosure>}</section><section className={panelClass}><h2>Scheduled jobs</h2>{data.canSchedule && data.rule.status === "PUBLISHED" && <Disclosure title="Record UTC schedule"><AutomationScheduleForm realm={realm} ruleId={data.rule.id} /></Disclosure>}<ul>{data.jobs.map(j => <li key={j.id}>{j.status} / next {j.nextRunAt.toISOString()} UTC / attempts {j.attempts} of {j.maxAttempts}{j.failureCode ? " / " + j.failureCode : ""}{data.canManage && j.status === "PENDING" && <Disclosure title="Cancel schedule"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={{ operation: "PAUSE_JOB", jobId: j.id, expectedVersion: j.version }} label="Cancel schedule" /></Disclosure>}</li>)}</ul>{!data.jobs.length && <p>No schedule recorded.</p>}</section><section className={panelClass}><h2>Recent source events</h2>{data.canProcess && data.rule.status === "PUBLISHED" && data.recentEvents.map(e => <Disclosure key={e.id} title={<>{e.eventType.replaceAll("_", " ")} / {e.createdAt.toISOString()} UTC</>}><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={{ operation: "PROCESS_EVENT", ruleId: data.rule.id, eventId: e.id }} label="Process event" /></Disclosure>)}{!data.recentEvents.length && <p>No authorized matching events in the recent window.</p>}</section><section className={panelClass}><h2>Execution history</h2><p>Published rules authorize only internal notifications and reminders. Historical executions do not grant current authority.</p><ul>{data.runs.map(r => <li key={r.id}>{r.status} / {utcTime.format(r.createdAt)} UTC{r.failureCode ? " / " + r.failureCode : ""} / attempts {r.attempts}{r.correlationId && <small> / Correlation {r.correlationId}</small>}<p>Result: {r.resultId ?? "No result recorded"} / Source event: {r.sourceEventId ?? "Scheduled scan or legacy source"}</p>{r.authority ? <p>Authority: {r.authority.action} / {r.authority.requiredPermission} / Published version: {r.authority.workflowVersionId ?? "Legacy rule"} / Owner: {r.authority.ownerUserId ?? "Account access restricted"} / Processor: {r.authority.processorUserId ?? "Account access restricted"}</p> : <p>Detailed execution authority was not recorded for this legacy run.</p>}<p>Audit: {r.audit === null ? "Not authorized" : r.audit.length ? r.audit.map(a => a.id).join(" / ") : "No execution audit available in this window"}</p></li>)}</ul>{!data.runs.length && <p>No executions recorded.</p>}{data.nextCursor && <Link href={href({ cursor: data.nextCursor })}>Next page</Link>}</section></section>;
    }
    if (view === "automation-runs") {
      const data = await niceJobsAutomationControl.executions(userId, { ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), ...(value("status") ? { status: value("status") } : {}), ...(value("cursor") ? { after: value("cursor") } : {}) });
      return <section className={pageClass}><header><h1>Execution history</h1><p>Track workflow attempts, outcomes and failures.</p></header>{nav}{admin ? <section className={styles.panel}><h2>Execution summary</h2>
        <dl className={styles.totals}>{Object.entries(data.counts).map(([status, count]) => <div key={status}><dt>{statusLabel(status)}</dt><dd>{count}</dd></div>)}</dl>
        <p className={styles.meta}><span>Scheduler · {statusLabel(data.scheduler)}</span>
          <span>Oldest pending · {data.oldestPendingAt ? utcTime.format(data.oldestPendingAt) + " UTC" : "None"}</span>
          <span>Last success · {data.lastSucceededAt ? utcTime.format(data.lastSucceededAt) + " UTC" : "None"}</span></p></section> : <><p>Scheduler: {data.scheduler.replaceAll("_", " ")}. Oldest pending: {data.oldestPendingAt ? utcTime.format(data.oldestPendingAt) + " UTC" : "None"}. Last success: {data.lastSucceededAt ? utcTime.format(data.lastSucceededAt) + " UTC" : "None"}.</p><div className="nj-command-metrics">{Object.entries(data.counts).map(([status, count]) => <div className="nj-command-metric" key={status}><span>{status.replaceAll("_", " ")}</span><strong>{count}</strong></div>)}</div></>}<Form method="get" action={base} className={filtersClass}><HiddenField name="view" value={view} />{scopeFields(true)}<ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
      options={[{ value: "", label: "All" }, ...["PROCESSING", "SUCCEEDED", "FAILED", "RETRY_PENDING", "DEAD_LETTER"].map(s => ({ value: s, label: statusLabel(s) }))]} /><Button type="submit" color="primary" className="button">Apply filters</Button>{value("status") && <Link href={href({status:undefined,cursor:undefined})}>Clear filter</Link>}</Form>{admin && data.records.length > 0 ? <section className={reports.panel}><h2>Executions</h2>
        <ReportTable label="Workflow executions" columns={["Workflow", "Status", "Started (UTC)", "Attempts", "Failure"]} rows={data.records.map(row => ({
          key: row.id, cells: [adminViews?.includes("automation-workflows") ? <Link href={href({ view: "automation-detail", ruleId: row.ruleId, cursor: undefined })}>{row.ruleName}</Link> : row.ruleName,
            badge(row.status), <time dateTime={row.createdAt.toISOString()}>{utcTime.format(row.createdAt)}</time>, row.attempts, row.failureCode ?? "—"],
        }))}/></section> : <ul className="nj-command-items">{data.records.map(r => <li key={r.id}><Link href={href({ view: "automation-detail", ruleId: r.ruleId, cursor: undefined })}>{r.ruleName}</Link><span>{r.status} / {utcTime.format(r.createdAt)} UTC / attempts {r.attempts}{r.failureCode ? " / " + r.failureCode : ""}</span></li>)}</ul>}{!data.records.length && <DirectoryEmpty>{value("status") ? "No executions match this status." : "No workflow executions have been recorded in this scope."}</DirectoryEmpty>}{data.nextCursor && <Link href={href({ cursor: data.nextCursor })}>Next page</Link>}{data.canProcess && <Disclosure title="Process due jobs"><WorkforceCommandForm realm={realm} operation="AUTOMATION" command={{ operation: "PROCESS_DUE", limit: 25 }} label="Process due jobs" /></Disclosure>}</section>;
    }
    const list = await workforceExceptions.list(userId, { ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), ...(value("status") ? { status: value("status") } : {}), ...(value("cursor") ? { after: value("cursor") } : {}) });
    const selected = value("exceptionId") ? await workforceExceptions.detail(userId, value("exceptionId")!) : null;
    const clearStatus = href({status: undefined, cursor: undefined, exceptionId: undefined});
    if (selected && value("divisionId") && selected.row.divisionId !== value("divisionId")) throw new AccessError("Exception outside the selected division");
    return <section className={admin ? pageClass : "nj-workspace nj-command " + reports.page}><header><h1>Exceptions and ownership</h1>
      <p>Review operational exceptions, assign an owner and track the next action.</p></header>{nav}
      <Form method="get" action={base} className={filtersClass}><HiddenField name="view" value={view}/>{scopeFields(true)}
        <ChoiceField name="status" defaultValue={value("status") ?? ""} label="Exception status"
          options={[{value: "", label: "All statuses"}, ...["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED"].map(s => ({value:s, label:statusLabel(s)}))]}/>
        <Button type="submit" color="primary" className="button">Apply filters</Button>{value("status") && <Link href={clearStatus}>Clear filter</Link>}
      </Form>
      {list.records.length ? <section className={reports.panel}><h2>Recorded exceptions</h2>
        <ReportTable label="Recorded exceptions" columns={["Exception", "Status", "Severity", "Owner", "Next action"]} rows={list.records.map(r => ({ key:r.id, cells:[
          <Link href={href({exceptionId:r.id}) + "#exception-detail"}>{statusLabel(r.kind)}</Link>, badge(r.status), statusLabel(r.severity),
          r.ownerUserId ? "Assigned" : "Unassigned", <>{r.nextAction}{r.sourceRuleId && (!adminViews || adminViews.includes("automation-workflows")) && <> <Link href={href({view:"automation-detail", ruleId:r.sourceRuleId, exceptionId:undefined, cursor:undefined, status:undefined})}>Open workflow</Link></>}</>,
        ]}))}/></section> : <DirectoryEmpty><strong>{value("status") ? "No matching exceptions" : "No recorded exceptions"}</strong><br/>
          {value("status") ? "Choose another status or clear the filter." : "Operational exceptions will appear here when they are recorded in your divisions."}</DirectoryEmpty>}
      {(value("cursor") || list.nextCursor) && <nav aria-label="Exception pages">{value("cursor") && <Link href={href({cursor:undefined, exceptionId:undefined})}>First page</Link>} {list.nextCursor && <Link href={href({cursor:list.nextCursor, exceptionId:undefined})}>Next page</Link>}</nav>}
      {selected && <section id="exception-detail" className={panelClass}><Link href={href({exceptionId:undefined})}>Back to exception list</Link>{admin ? <>
        <h2>{statusLabel(selected.row.kind)}</h2>
        <p className={styles.meta}>{badge(selected.row.status)}<span>{statusLabel(selected.row.severity)} severity</span>
          <span>Detected <time dateTime={selected.row.detectedAt.toISOString()}>{utcTime.format(selected.row.detectedAt)} UTC</time></span></p>
        <dl className={styles.totals}>
          <div><dt>Owner</dt><dd>{selected.owners.find(owner => owner.id === selected.row.ownerUserId)?.name ?? (selected.row.ownerUserId ? "Assigned" : "Unassigned")}</dd></div>
          <div><dt>Next action</dt><dd>{selected.row.nextAction}</dd></div>
          {selected.row.resolutionEvidence && <div><dt>Resolution</dt><dd>{selected.row.resolutionEvidence}</dd></div>}
        </dl></> : <><h2>Exception detail</h2><p>Owner · {selected.owners.find(owner => owner.id === selected.row.ownerUserId)?.name ?? (selected.row.ownerUserId ? "Assigned" : "Unassigned")}</p><p>{statusLabel(selected.row.kind)} / {selected.row.status} / detected {utcTime.format(selected.row.detectedAt)} UTC</p><p>{selected.row.nextAction}</p>{selected.row.resolutionEvidence && <p>Resolution: {selected.row.resolutionEvidence}</p>}</>}{selected.canManage && <>{selected.owners.length > 0 && selected.row.status !== "RESOLVED" && <Disclosure title="Assign owner"><WorkforceCommandForm realm={realm} operation="WORKFORCE_EXCEPTION" command={{ operation: "ASSIGN", id: selected.row.id, revision: selected.row.revision }} label="Assign owner" ownerChoices={selected.owners} /></Disclosure>}{(selected.row.status === "OPEN" ? ["ACKNOWLEDGE", "START", "RESOLVE"] : selected.row.status === "ACKNOWLEDGED" ? ["START", "RESOLVE"] : selected.row.status === "IN_PROGRESS" ? ["RESOLVE"] : selected.row.status === "RESOLVED" ? ["REOPEN"] : []).map(operation => <Disclosure key={operation} title={admin ? statusLabel(operation) : operation.replaceAll("_", " ")}><WorkforceCommandForm realm={realm} operation="WORKFORCE_EXCEPTION" command={{ operation, id: selected.row.id, revision: selected.row.revision }} label={admin ? statusLabel(operation) : operation.replaceAll("_", " ")} /></Disclosure>)}</>}<h3>History</h3><ul>{selected.history.map(h => <li key={h.id}>{h.eventType.replaceAll("_", " ")} / {utcTime.format(h.createdAt)} UTC / {h.status}</li>)}</ul></section>}</section>;
  } catch (error) {
    if (error instanceof AccessError || error instanceof ZodError) return <section className="nj-workspace"><h1>Workforce control unavailable</h1><p>This view requires current permission in the selected division.</p><Link href={href({view:view === "automation-detail" ? "automation-workflows" : "office-admin",ruleId:undefined,exceptionId:undefined})}>{view === "automation-detail" ? "Back to workflows" : "Back to overview"}</Link></section>;
    throw error;
  }
}
