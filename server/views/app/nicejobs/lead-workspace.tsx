import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { Anchor, Link } from "@client/components/ui/navigation";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Disclosure } from "@client/components/ui/disclosure";
import { Button } from "@client/components/ui/primitives";
import { ParticipantNav } from "@client/app/app/nicejobs/participant-nav";
import { ZodError } from "zod";
import { randomUUID } from "node:crypto";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { leadService as service } from "@server/services/nicejobs/leads";
import { employeeService } from "@server/services/nicejobs/employee";
import { launchOpportunities } from "@server/services/nicejobs/in-house-opportunity";
import { leadSources } from "@server/services/nicejobs/lead-input";
import { formatUserTime } from "@client/lib/timezone";
import { LeadCommand, type LeadField } from "@client/app/app/nicejobs/lead-form";
import { AssignedFilters, AssignedLeads, FollowupQueue } from "./lead-records";
import { LeadDetail } from "./lead-detail";
import { Feedback } from "@client/components/ui/feedback";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/lead-records.module.css";

const choices = (values: readonly string[]) => values.map(id => ({ id, name: id.replaceAll("_", " ") }));
const reason: LeadField = { name: "reason", label: "Reason", type: "textarea", required: true };
const note: LeadField = { name: "notes", label: "Notes", type: "textarea" };
export const leadViews = ["my-leads", "my-followups", "lead-detail", "lead-pool", "lead-policies"];
export async function LeadWorkspace({ userId, realm, base, query, requireOwn = false }: { requireOwn?:boolean; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = value("view") ?? "my-leads", own = view.startsWith("my-");
  const href = (updates: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [key, v] of Object.entries(query)) if (typeof v === "string") p.set(key, v); for (const [key, v] of Object.entries(updates)) { if (v) p.set(key, v); else p.delete(key); } return base + "?" + p; };
  const command = (operation: string, data = {}) => ({ operation, idempotencyKey: randomUUID(), ...data });
  try {
    const detail = view === "lead-detail" ? await service.detail(userId, value("leadId") ?? "", value("activityCursor"), value("followupCursor"), value("historyCursor"),requireOwn) : null;
    const config = !own && !detail ? await service.configuration(userId, value("divisionId")) : null;
    const fields = Object.fromEntries(["companyId", "divisionId", "workerAssignmentId", "source", "status", "priority", "ownership", "search", "queue"].flatMap(k => value(k) ? [[k, value(k)]] : []));
    const enquiriesAt = view === "lead-pool" ? value("enquiriesAt") : undefined;
    const leadFilters = ["workerAssignmentId", "ownership", "search", "queue", "source", "priority", "status", "from", "until"];
    const filtered = leadFilters.some(key => value(key) && !(key === "queue" && value(key) === "all"));
    const enquiryFilter = enquiriesAt ? { enquiriesAt, opportunity: value("opportunity") } : {};
    const list = view !== "lead-detail" && view !== "lead-policies" && view !== "my-followups" ? await service.list(userId, { ...fields, ...enquiryFilter, ...(value("from") ? { from: new Date(value("from")! + "T00:00:00Z").toISOString() } : {}), ...(value("until") ? { until: new Date(value("until")! + "T00:00:00Z").toISOString() } : {}), ...(value("cursor") ? { after: value("cursor") } : {}) }, own) : null;
    const followupPage = view === "my-followups" ? await service.followups(userId, { ...(value("cursor") ? { after: value("cursor") } : {}), ...(value("queue") ? { queue: value("queue") } : {}), search: value("search") ?? "" }) : null;
    const workerDay = view === "my-followups" ? await employeeService.day(userId) : null;
    const contextHref = (destination: string) => { const p = new URLSearchParams({ view: destination }); const company = detail?.lead.companyId ?? value("companyId"), division = detail?.lead.divisionId ?? value("divisionId"); if (company) p.set("companyId", company); if (division) p.set("divisionId", division); return base + "?" + p; };
    const workerOptions = detail?.canAssign && detail.canPerform ? await service.workers(userId, detail.lead.policyId, value("workerSearch"), value("workerCursor")) : null;
    const trackerParams = new URLSearchParams({ view: "admission-tracker" });
    for (const key of ["search", "filter", "stage", "opportunity", "cursor", "reviewAfter", "job", "tool"]) {
      const field = value(key);
      if (field) trackerParams.set(key, field);
    }
    const detailKeys = { leadId:undefined, fromView:undefined, focusFollowup:undefined, activityCursor:undefined,
      followupCursor:undefined, historyCursor:undefined, workerCursor:undefined, workerSearch:undefined };
    const openLead = (id: string, followup?: string) => href({ ...detailKeys, view:"lead-detail", leadId:id, fromView:view,
      focusFollowup:followup }) + (followup ? "#lead-followups" : "");
    const staffNavigation = realm === "jobs" && query.control === "boss" ? (
      view === "lead-policies"
        ? <Link href={contextHref("lead-pool")}>Back to lead pool</Link>
        : <Link href={contextHref("lead-policies")}>Lead policies</Link>
    ) : <nav aria-label="Lead workspace" className={detail ? layout.toolbar : undefined}><Link href={contextHref("active-workforce")}>Workforce</Link>
      <Link href={base+"?view=finance-wallets"}>Financial control</Link><Link href={contextHref("lead-pool")}>Lead Pool</Link>
      <Link href={contextHref("lead-policies")}>Lead Policies</Link></nav>;
    if (own || detail) {
      const participant = query.control !== "boss" && (requireOwn || own || detail?.own);
      const origin = participant ? value("fromView") === "my-followups" ? "my-followups" : "my-leads" : "lead-pool";
      const tracker = requireOwn && value("fromTracker") === "1";
      const fromLevels = participant && value("fromView") === "level-leads";
      const back = fromLevels ? base + "?view=journey-map" : tracker ? base + "?" + trackerParams : value("fromView") === origin
        ? href({ ...detailKeys, view:origin }) : contextHref(origin);
      const queueHref = (next: string) => href({...Object.fromEntries([...leadFilters,"cursor"].map(k=>[k,undefined])), view:next});
      return <section className={[s.page,layout.surface,styles.page].join(" ")}>
        <header className={s.heading}><h1>{detail ? detail.lead.name : view === "my-followups" ? "Follow-up queue" : "My leads"}</h1>
          <p>{detail ? detail.lead.companyName+" / "+detail.lead.divisionName : view === "my-followups" ?
            "See who needs a follow-up and open the lead to record the outcome." : "Find assigned enquiries, review their priority and open a lead to plan your next contact."}</p></header>
        {participant ? <ParticipantNav base={base} view={view} workspaceId={value("workspaceId")}/> : staffNavigation}
        {detail ? <Anchor className={s.back} href={back}>{fromLevels ? "Back to Your Levels" : tracker ? "Back to Admission Tracker" : origin === "my-followups" ? "Back to follow-up queue" :
          origin === "lead-pool" ? "Back to lead pool" : "Back to my leads"}</Anchor> :
          <nav aria-label="Lead queues" className={layout.toolbar+" "+styles.queues}>{[["my-leads","Assigned leads"],["my-followups","Follow-up queue"]].map(([key,label])=>
            <Anchor key={key} href={queueHref(key)} aria-current={view===key ? "page" : undefined}>{label}</Anchor>)}</nav>}
        {list && <AssignedLeads {...{base,query,href,openLead,list}} claim={row=><LeadCommand realm={realm}
          command={command("CLAIM",{leadId:row.id,revision:row.revision})} label="Claim lead" fields={[reason]}/>}/>}
        {followupPage && workerDay && <FollowupQueue {...{base,query,href,openLead}} page={followupPage} day={workerDay}/>}
        {detail && <LeadDetail {...{detail,realm,base,query,href}} workers={workerOptions}/>}
      </section>;
    }
    return <section className="nj-workspace nj-worker nj-leads"><header><p>Nice Jobs / AIRA Career Hub</p>
      <h1>{view === "lead-policies" ? "Lead Policies" : "Lead Pool"}</h1></header>{staffNavigation}
      {enquiriesAt && <p>Participant-generated enquiries · {launchOpportunities.find(item => item.code === enquiryFilter.opportunity)?.name ?? "All opportunities"} · Through {formatUserTime(new Date(enquiriesAt), "UTC")}. <Link href={contextHref("lead-pool")}>View all leads</Link></p>}
      {list && <><AdminDirectoryFilters title="Find leads" active={filtered}><Form method="get" className="nj-filters"><HiddenField name="view" value={view} />{enquiriesAt && <HiddenField name="enquiriesAt" value={enquiriesAt} />}{enquiryFilter.opportunity && <HiddenField name="opportunity" value={enquiryFilter.opportunity} />}{config && <>{[["companyId", "Company", [config.company]], ["divisionId", "Division", config.divisions]].map(([key, label, rows]) => <div key={String(key)} className="nj-field"><ChoiceField name={String(key)} defaultValue={value(String(key)) ?? ""} label={String(label)}
      options={[{ value: "", label: "All authorized" }, ...(rows as { id: string; name: string }[]).map(o => ({ value: o.id, label: o.name }))]} /></div>)}<ChoiceField aria-label="Worker" name="workerAssignmentId" defaultValue={value("workerAssignmentId") ?? ""} label="Worker"
      options={[{ value: "", label: "All authorized" }, ...config.workers.map(w => ({ value: w.id, label: w.name })), ...(value("workerAssignmentId") && !config.workers.some(w => w.id === value("workerAssignmentId")) ? [{ value: value("workerAssignmentId"), label: "Selected worker" }] : [])]} /><ChoiceField name="ownership" defaultValue={value("ownership") ?? ""} label="Ownership"
      options={[{ value: "", label: "All" }, { value: "unassigned", label: "Unassigned" }, { value: "assigned", label: "Assigned" }]} /></>}
        <TextField name="search" defaultValue={value("search")} maxLength={200} label="Find lead" />{[["source", "Source", leadSources], ["priority", "Priority", ["LOW", "NORMAL", "HIGH", "CRITICAL"]], ["queue", "Queue", ["today", "new", "priority", "recent", "attention", ...(own ? ["available"] : [])]]].map(([key, label, values]) => <div key={String(key)} className="nj-field"><ChoiceField name={String(key)} defaultValue={key === "queue" && value("queue") === "all" ? "" : value(String(key)) ?? ""} label={String(label)}
      options={[{ value: "", label: "All" }, ...(values as readonly string[]).map(v => ({ label: v }))]} /></div>)}<TextField name="status" defaultValue={value("status")} maxLength={120} label="State" /><TextField name="from" type="date" defaultValue={value("from")} label="Created from (UTC)" /><TextField name="until" type="date" defaultValue={value("until")} label="Created before (UTC)" /><Button type="submit" color="primary" className="button">Filter</Button>{filtered && <Link href={href(Object.fromEntries([...leadFilters, "cursor"].map(key => [key, undefined])))}>Clear filters</Link>}</Form></AdminDirectoryFilters>
        <div className="nj-worker-list">{list.records.map(l => <article key={l.id}><h2>{value("queue") === "available" ? l.name : <Link href={openLead(l.id)}>{l.name}</Link>}</h2><p>{l.workflowInstance?.currentState.key ?? "Unavailable"} / {l.priority} / {l.source}</p><p>{l.currentWorkerAssignmentId ? "Assigned" : "Unassigned"}</p>{value("queue") === "available" && <LeadCommand realm={realm} command={command("CLAIM", { leadId: l.id, revision: l.revision })} label="Claim lead" fields={[reason]} />}</article>)}</div>{!list.records.length && <p>No leads match this authorized queue.</p>}{list.nextCursor && <Link href={href({ cursor: list.nextCursor })}>Next page</Link>}</>}
      {config?.workersTruncated && <p>Worker choices show the first 50 authorized records. Narrow the division or open a worker from Workforce.</p>}
      {config && view === "lead-pool" && <section><h2>New Lead</h2>{!config.policies.length ? <p>No published lead policy is configured.</p> : config.policies.filter(p => config.canCreate.includes(p.divisionId)).map(p => <Disclosure key={p.id} title={p.name}><LeadCommand realm={realm} command={command("CREATE", { policyId: p.id })} label="Create lead" fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone with country code", required: true }, { name: "email", label: "Email" }, { name: "location", label: "Location" }, { name: "workerAssignmentId", label: "Assign worker (optional)", type: "select", choices: config.workers.filter(w => w.divisionId === p.divisionId && p.eligibility.some(e => e.versionId === w.versionId)) }, { name: "source", label: "Source", type: "select", choices: choices(JSON.parse(p.allowedSources)), required: true }, { name: "priority", label: "Priority", type: "select", value: "NORMAL", choices: choices(["LOW", "NORMAL", "HIGH", "CRITICAL"]) }, note]} /></Disclosure>)}</section>}
      {config && view === "lead-policies" && <><ul>{config.policies.map(p => <li key={p.id}>{p.name} / Claim: {p.claimAllowed ? "Enabled" : "Disabled"} / Unassign: {p.unassignAllowed ? "Enabled" : "Disabled"}</li>)}</ul>{config.canConfigure.length > 0 && <LeadCommand realm={realm} label="Create lead policy" command={command("POLICY")} fields={[{ name: "name", label: "Policy name", required: true }, { name: "divisionId", label: "Business division", type: "select", choices: config.divisions.filter(d => config.canConfigure.includes(d.id)), required: true }, { name: "definitionId", label: "Published workflow", type: "select", choices: config.workflows.map(w => ({ id: w.id, name: w.name })), required: true }, { name: "versionIds", label: "Eligible published job versions", type: "multiple", choices: config.versions.map(v => ({ id: v.id, name: v.title + " / v" + v.number })), required: true }, { name: "allowedSources", label: "Allowed sources", type: "multiple", choices: choices(leadSources), required: true }, { name: "followupRequiredStates", label: "States requiring follow-up (comma-separated keys)", type: "keys" }, { name: "claimAllowed", label: "Allow authorized self-claim", type: "checkbox" }, { name: "unassignAllowed", label: "Allow authorized unassignment", type: "checkbox" }]} />}</>}
    </section>;
  } catch (e) {
    if (!(e instanceof AccessError || e instanceof NiceJobsError || e instanceof ZodError || e instanceof RangeError)) throw e;
    if (view === "my-leads" && ((e instanceof ZodError && e.issues.some(issue => issue.message === "Invalid date range")) || e instanceof RangeError)) {
      return <section className={[s.page,layout.surface,styles.page].join(" ")}><header className={s.heading}><h1>My leads</h1></header>
        <ParticipantNav base={base} view={view} workspaceId={value("workspaceId")}/>
        <AssignedFilters {...{base,query,href}} dateError="Enter valid dates with the end date on or after the start date."/></section>;
    }
    return <section className={[s.page,layout.surface].join(" ")}><header className={s.heading}><h1>Lead workspace unavailable</h1></header>
      <Feedback tone="danger">This view or action is unavailable with the current filters or access.</Feedback>
      {own && <Anchor href={base+"?view="+view}>Reset queue filters</Anchor>}<Link href={base}>Return to Nice Jobs</Link></section>;
  }
}
