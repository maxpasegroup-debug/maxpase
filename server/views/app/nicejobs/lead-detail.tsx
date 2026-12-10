import type { ReactNode } from "react";
import { randomUUID } from "node:crypto";
import type { leadService } from "@server/services/nicejobs/leads";
import { Anchor } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { LeadCommand, type LeadField } from "@client/app/app/nicejobs/lead-form";
import { LeadBadge, LeadPages, LeadTime, QueryFields, leadLabel, valueOf, type Href, type Query } from "./lead-records";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/lead-records.module.css";

type Detail = Awaited<ReturnType<typeof leadService.detail>>;
type Props = { detail: Detail; realm: string; base: string; query: Query; href: Href; workers: Awaited<ReturnType<typeof leadService.workers>> | null };
const choices = (values: string[]) => values.map(id => ({id, name:leadLabel(id)}));
const reason: LeadField = { name:"reason", label:"Reason", type:"textarea", required:true, maxLength:1000 };
const note: LeadField = { name:"notes", label:"Notes", type:"textarea" };
const contactTypes = choices(["CALL","EMAIL","MEETING","OTHER"]);
const typeField: LeadField = { name:"type", label:"Contact type", type:"select", required:true, choices:contactTypes };
const nextFollowup: LeadField[] = [
  {name:"nextFollowup.scheduledAt", label:"Next follow-up time (UTC, optional)", type:"datetime-local"},
  {name:"nextFollowup.type", label:"Next follow-up type", type:"select", value:"CALL", choices:contactTypes, requiredWhen:"nextFollowup.scheduledAt"},
  {name:"nextFollowup.purpose", label:"Next follow-up purpose", maxLength:1000, requiredWhen:"nextFollowup.scheduledAt"},
];
const contactResult: LeadField[] = [
  {name:"outcome",label:"Outcome",required:true}, {name:"nextAction",label:"Next action",required:true},
];
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

export function LeadDetail({ detail, workers, realm, base, query, href }: Props) {
  const {lead, timezone} = detail;
  const owner = detail.own ? "You" : lead.ownerName ?? (lead.assigned ? "Assigned worker" : "Unassigned");
  const showSop = detail.own && query.control !== "boss";
  const sop = (type: string, id: string) => base + "?" + new URLSearchParams({view:"work-sops",type,resourceId:id});
  const action = (operation: string, label: string, fields: LeadField[] = [], extra: Record<string, unknown> = {}, prompt?: string) => (
    <LeadCommand realm={realm} label={label} fields={fields} prompt={prompt} command={{
      operation, idempotencyKey:randomUUID(), leadId:lead.id, revision:lead.revision, ...extra,
    }}/>
  );
  const focus = valueOf(query,"focusFollowup");
  const selected = detail.followups.find(row=>row.id===focus);
  const timedFollowups = [...detail.followups].sort((a,b)=>a.scheduledAt.getTime()-b.scheduledAt.getTime());
  const ordered = selected ? [selected,...timedFollowups.filter(row=>row.id!==selected.id)] : timedFollowups;
  return <>
    <section className={s.panel + " " + layout.priority}><div className={s.titleRow}><h2>Next contact</h2>
      <LeadBadge value={lead.status}/><LeadBadge value={lead.priority} text={leadLabel(lead.priority)+" priority"}/></div>
      <dl className={s.facts + " " + styles.facts}>
        <Fact label="Owner">{owner}</Fact><Fact label="Next action">{detail.nextAction ?? "No next action recorded"}</Fact>
        <Fact label="Next follow-up">{detail.nextFollowup ? <><strong>{detail.nextFollowup.purpose}</strong><br/><LeadTime date={detail.nextFollowup.scheduledAt} timezone={timezone}/></> : "Not scheduled"}</Fact>
        <Fact label="Phone"><Anchor href={"tel:"+lead.phone}>{lead.phone}</Anchor></Fact>
      </dl>
      {detail.canPerform && <Disclosure title="Record contact and outcome">{action("CONTACT","Record contact",[typeField,...contactResult,note,...nextFollowup])}</Disclosure>}
    </section>
    <nav aria-label="Lead sections" className={layout.toolbar}><Anchor href="#lead-followups">Follow-ups</Anchor><Anchor href="#lead-activity">Activity</Anchor><Anchor href="#lead-ownership">Ownership</Anchor></nav>
    <section className={s.panel}><h2>Enquiry details</h2><dl className={s.facts + " " + styles.facts}>
      <Fact label="Enquiry ID"><code>{lead.id}</code></Fact><Fact label="Source">{leadLabel(lead.source)}</Fact>
      <Fact label="Email">{lead.email ?? "Not recorded"}</Fact><Fact label="Location">{lead.location ?? "Not recorded"}</Fact>
      <Fact label="Last activity">{detail.latestActivity ? <>{leadLabel(detail.latestActivity.kind)} · <LeadTime date={detail.latestActivity.createdAt} timezone={timezone}/></> : "No activity recorded"}</Fact></dl>
      {showSop && <Anchor href={sop("LEAD",lead.id)}>Related SOP</Anchor>}
      {detail.canPerform && <Disclosure title="Edit enquiry">{action("EDIT","Save enquiry details",[
        {name:"name",label:"Learner name",value:lead.name,required:true,maxLength:200},
        {name:"location",label:"Location (optional)",value:lead.location ?? "",maxLength:200},
      ])}</Disclosure>}
    </section>
    <section id="lead-followups" className={s.group}><h2>Follow-ups</h2>
      {detail.canPerform && lead.assigned && <Disclosure title="Schedule follow-up">{action("SCHEDULE","Schedule follow-up",[
        {name:"scheduledAt",label:"Follow-up time (UTC)",type:"datetime-local",required:true},typeField,{name:"purpose",label:"Purpose",required:true},note,
      ])}</Disclosure>}
      {focus && !selected && <p className={s.secondary}>The selected contact is outside this page of follow-ups.</p>}
      {ordered.map(row=><article key={row.id} className={s.panel + (row.id === focus ? " " + styles.selected : "")}>
        <header><LeadBadge value={row.state} text={row.state === "MISSED" ? "Overdue" : row.state === "DUE" ? "Due today" : leadLabel(row.state)}/>
          <span className={s.secondary}>{leadLabel(row.type)}</span></header>
        <h3>{row.purpose}</h3><p><LeadTime date={row.scheduledAt} timezone={timezone}/></p>
        {(row.outcome || row.notes || row.nextAction) && <dl className={s.facts + " " + styles.facts}>
          {row.outcome && <Fact label="Outcome">{row.outcome}</Fact>}{row.notes && <Fact label="Notes">{row.notes}</Fact>}
          {row.nextAction && <Fact label="Next action">{row.nextAction}</Fact>}</dl>}
        {showSop && <Anchor href={sop("FOLLOWUP",row.id)}>Follow-up SOP</Anchor>}
        {detail.canPerform && row.status === "SCHEDULED" && <>
          <Disclosure title="Complete follow-up">{action("COMPLETE","Complete follow-up",[...contactResult,...nextFollowup],{followupId:row.id,followupRevision:row.revision})}</Disclosure>
          <Disclosure title="Cancel follow-up">{action("CANCEL","Cancel follow-up",[reason],{followupId:row.id,followupRevision:row.revision},
            "Cancel this scheduled follow-up and record the reason?")}</Disclosure>
          {detail.canRemind && ["DUE","MISSED"].includes(row.state) && <Disclosure title="Send in-app reminder">{action("REMIND","Send in-app reminder",[],{followupId:row.id})}</Disclosure>}
        </>}
      </article>)}
      {!ordered.length && <div className={s.empty}><p>No follow-ups recorded on this page.</p></div>}
      <LeadPages {...{query,href}} field="followupCursor" next={detail.followupNextCursor} label="Lead follow-up" hash="#lead-followups"/>
    </section>
    <section id="lead-activity" className={s.panel}><h2>Activity</h2>
      {detail.canPerform && <Disclosure title="Add note">{action("NOTE","Add note",[
        {...note,required:true}, ...(!detail.own ? [{name:"visibility",label:"Visibility",type:"select" as const,value:"WORKER",choices:choices(["WORKER","MANAGEMENT"])}] : []),
      ])}</Disclosure>}
      {detail.activity.length ? <ol className={styles.timeline}>{[...detail.activity].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()).map(row =>
        <li key={row.id}><h3>{leadLabel(row.kind)}</h3><p className={s.secondary}><LeadTime date={row.createdAt} timezone={timezone}/> · {row.visibility === "MANAGEMENT" ? "Management only" : "Shared"}</p>
          <dl className={s.facts}>{[["notes","Notes"],["outcome","Outcome"],["nextAction","Next action"],["reason","Reason"]].map(([key,label])=>row.metadata[key] ?
            <Fact key={key} label={label}>{String(row.metadata[key])}</Fact> : null)}</dl></li>)}</ol> : <p className={s.emptyLine}>No activity recorded on this page.</p>}
      <LeadPages {...{query,href}} field="activityCursor" next={detail.nextCursor} label="Activity" hash="#lead-activity"/>
    </section>
    {detail.canPerform && (detail.transitions.length>0 || detail.canAssist) && <section className={s.panel}><h2>Workflow and support</h2>
      {detail.transitions.map(t=><Disclosure key={t.id} title={"Move to "+leadLabel(t.toState.key)}>{action("TRANSITION","Move to "+leadLabel(t.toState.key),
        [reason,...(t.toState.key ? [{name:"cancelScheduled",label:"Cancel scheduled follow-ups when closing",type:"checkbox" as const}] : [])],{transitionId:t.id})}</Disclosure>)}
      {detail.canAssist && <Disclosure title="Request manager assistance">{action("ASSIST","Request assistance",[reason,{name:"description",label:"What is blocking you?",type:"textarea",required:true}])}</Disclosure>}
    </section>}
    <section id="lead-ownership" className={s.panel}><h2>Ownership</h2><p>Current owner · {owner}</p>
      {detail.canAssign && detail.canPerform && <>
        <Disclosure title="Assign or reassign lead" defaultOpen={Boolean(query.workerSearch || query.workerCursor)}>
          <div className={layout.stack}><Form method="get" action={base+"#lead-ownership"} className={styles.fields}>
            <QueryFields query={{...query,view:"lead-detail",leadId:lead.id}} omit={["workerSearch","workerCursor"]}/>
            <TextField name="workerSearch" label="Find eligible worker" defaultValue={valueOf(query,"workerSearch")} maxLength={200}/>
            <Button type="submit" color="primary">Find workers</Button></Form>
            {query.workerSearch && <Anchor href={href({workerSearch:undefined,workerCursor:undefined})+"#lead-ownership"}>Clear worker search</Anchor>}
            <LeadPages {...{query,href}} field="workerCursor" next={workers?.nextCursor} label="Eligible worker" hash="#lead-ownership"/>
            {workers?.records.length ? action("ASSIGN","Assign or reassign lead",[
              {name:"workerAssignmentId",label:"Eligible worker",type:"select",required:true,choices:workers.records},reason,...nextFollowup,
            ],{},lead.assigned ? "Change this lead’s owner and cancel the previous assignment’s scheduled follow-ups?" : undefined) :
              <p className={s.emptyLine}>No eligible workers on this page.</p>}
          </div></Disclosure>
        {detail.canUnassign && lead.assigned && <Disclosure title="Unassign lead">{action("UNASSIGN","Unassign and cancel scheduled follow-ups",[reason],{},
          "Remove the current owner and cancel this assignment’s scheduled follow-ups?")}</Disclosure>}
      </>}
      <h3>Assignment history</h3>
      {detail.history.length ? <ol className={styles.timeline}>{[...detail.history].sort((a,b)=>b.assignedAt.getTime()-a.assignedAt.getTime()).map(row=>
        <li key={row.id}><LeadBadge value={row.status}/><p>Assigned <LeadTime date={row.assignedAt} timezone={timezone}/></p>
          {row.unassignedAt && <p>Ended <LeadTime date={row.unassignedAt} timezone={timezone}/></p>}{row.reason && <p>{row.reason}</p>}</li>)}</ol> :
        <p className={s.emptyLine}>No assignment history on this page.</p>}
      <LeadPages {...{query,href}} field="historyCursor" next={detail.historyNextCursor} label="Ownership history" hash="#lead-ownership"/>
    </section>
  </>;
}
