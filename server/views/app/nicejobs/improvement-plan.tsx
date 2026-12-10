import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import type { performanceService } from "@server/services/nicejobs/performance";
import { PerformanceEditor } from "@client/app/app/nicejobs/performance-form";
import { Disclosure } from "@client/components/ui/disclosure";
import { Anchor } from "@client/components/ui/navigation";
import { Badge, Fact, PerformanceCommand, RecordPage, ReviewPages, Stamp, label, reason, type EvidenceOptions, type Href } from "./performance-records";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/performance-records.module.css";

type Plan = Awaited<ReturnType<typeof performanceService.pipDetail>>;
export function ImprovementPlan({ plan, management, realm, evidence, href, cursor, navigation }: {
  plan:Plan; management:boolean; realm:string; evidence:EvidenceOptions; href:Href; cursor?:string; navigation:ReactNode;
}) {
  const active = ["ACTIVE","UNDER_REVIEW"].includes(plan.status);
  const editable = active || plan.status==="DRAFT";
  const ownerActions = !management && plan.canRespond;
  const reviewAction = management && plan.canReview && active;
  const manageActions = management && plan.canManage && editable;
  const data = {pipId:plan.id,revision:plan.revision};
  const objectiveRows = [...plan.objectives].sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt));
  const sourceName = (ref: {type:string;id:string}) => evidence.choices.find(c=>c.type===ref.type && c.id===ref.id)?.name ?? ref.id;
  const originalChoices = [...evidence.choices];
  for (const { reference } of plan.supportActions) {
    if (reference && !originalChoices.some(c=>c.id===reference.id && c.type===reference.type)) originalChoices.push({...reference,name:sourceName(reference)});
  }
  const managers = [...evidence.managers];
  if (plan.managerId && !managers.some(m=>m.id===plan.managerId)) managers.push({id:plan.managerId,name:"Current manager"});
  return <RecordPage title={plan.title} status={plan.status} context={"Improvement plan · "+plan.name}
    back={<Anchor href={href({view:management?"pips":"worker-pips",pipId:undefined,reviewCursor:undefined})}>Back to improvement plans</Anchor>} navigation={navigation}>
    <section className={s.panel+" "+layout.priority}><h2>{editable ? "Review and next steps" : "Plan outcome"}</h2>
      <p className={styles.prose}>{plan.workerMessage}</p>
      <dl className={s.facts+" "+styles.facts}>
        <Fact name="Review date"><Stamp value={plan.reviewAt} timezone={plan.timezone}/></Fact>
        <Fact name="Start date"><Stamp value={plan.startAt} timezone={plan.timezone}/></Fact>
        {management && <Fact name="Worker visibility">{plan.released?"Released":"Not released"}</Fact>}
        {plan.requiredAck && <Fact name="Worker receipt">{plan.acknowledgedAt ? <Stamp value={plan.acknowledgedAt} timezone={plan.timezone}/> : "Pending"}</Fact>}
        {plan.outcome && <Fact name="Recorded outcome">{plan.outcome}</Fact>}
      </dl>
      {ownerActions && plan.requiredAck && !plan.acknowledgedAt && <Disclosure title="Acknowledge plan"><PerformanceCommand realm={realm} operation="PIP_ACK" title="Acknowledge plan" data={{pipId:plan.id}}/></Disclosure>}
      {ownerActions && <Disclosure title="Provide comments and evidence"><PerformanceEditor realm={realm} mode="PIP_RESPONSE" command={{operation:"PIP_RESPONSE",idempotencyKey:randomUUID(),pipId:plan.id}} evidence={evidence.choices}/></Disclosure>}
      {reviewAction && <Disclosure title="Record plan review"><PerformanceEditor realm={realm} mode="PIP_REVIEW" command={{operation:"PIP_REVIEW",idempotencyKey:randomUUID(),...data}}
        evidence={evidence.choices} canPrivate={plan.canPrivate}/></Disclosure>}
      {manageActions && plan.status==="DRAFT" && <Disclosure title="Activate plan"><PerformanceCommand realm={realm} operation="PIP_ACTIVATE" title="Activate plan" data={data} fields={[reason]}/></Disclosure>}
      {manageActions && active && !plan.released && <Disclosure title="Release plan to worker"><PerformanceCommand realm={realm} operation="PIP_RELEASE" title="Release plan to worker" data={data} fields={[reason]}/></Disclosure>}
    </section>
    <nav aria-label="Plan sections" className={layout.toolbar}><Anchor href="#objectives">Objectives</Anchor><Anchor href="#support">Support</Anchor><Anchor href="#reviews">Review history</Anchor></nav>
    <section id="objectives" className={s.group}><h2>Improvement objectives</h2>
      {objectiveRows.length ? objectiveRows.map(o=><article key={o.key} className={s.panel}>
        <header className={styles.heading}><h3>{o.objective}</h3><Badge value={o.status}/></header>
        <dl className={s.facts+" "+styles.facts}><Fact name="Due"><Stamp value={o.dueAt} timezone={plan.timezone}/></Fact>
          <Fact name="Objective review"><Stamp value={o.reviewAt} timezone={plan.timezone}/></Fact><Fact name="Baseline">{o.baseline}</Fact>
          <Fact name="Expected improvement">{o.expectedImprovement}</Fact><Fact name="Evidence source">{label(o.source)}</Fact>
          {o.notes && <Fact name="Guidance">{o.notes}</Fact>}</dl></article>) : <p className={s.empty}>No objectives recorded.</p>}
    </section>
    <section id="support" className={s.panel}><h2>Support actions</h2>{plan.supportActions.length ? <ul className={styles.history}>
      {plan.supportActions.map((a,i)=><li key={i}><p>{a.description}</p>{a.reference && <small>{label(a.reference.type)} · {sourceName(a.reference)}</small>}</li>)}
    </ul> : <p className={s.emptyLine}>No support actions recorded.</p>}</section>
    {management && (plan.reason || (plan.canPrivate && plan.privateNote) || manageActions) && <section className={s.panel}><h2>Plan management</h2>
      {plan.reason && <p>Management reason · {plan.reason}</p>}{plan.canPrivate && plan.privateNote && <p>Private note · {plan.privateNote}</p>}
      {manageActions && <>
        <Disclosure title="Amend improvement plan"><PerformanceEditor realm={realm} mode="PIP" command={{operation:"PIP_EDIT",idempotencyKey:randomUUID(),...data}}
          initialPip={{title:plan.title,managerId:plan.managerId!,reason:plan.reason!,workerMessage:plan.workerMessage,privateNote:plan.privateNote ?? undefined,startAt:plan.startAt.toISOString(),
            reviewAt:plan.reviewAt.toISOString(),requiredAck:plan.requiredAck,objectives:plan.objectives,supportActions:plan.supportActions}}
          managers={managers} evidence={originalChoices} canPrivate={plan.canPrivate}/></Disclosure>
        {plan.status==="UNDER_REVIEW" && <Disclosure title="Complete reviewed plan"><PerformanceCommand realm={realm} operation="PIP_COMPLETE" title="Complete plan" data={data}
          fields={[reason,{name:"outcome",label:"Human-reviewed outcome",type:"textarea",required:true,maxLength:2000}]} prompt="Complete this improvement plan with the recorded outcome?"/></Disclosure>}
        <Disclosure title="Cancel plan"><PerformanceCommand realm={realm} operation="PIP_CANCEL" title="Cancel plan" data={data} fields={[reason]}
          prompt="Cancel this improvement plan and record the reason?"/></Disclosure>
      </>}
    </section>}
    <section id="reviews" className={s.panel}><h2>Review history</h2>
      {plan.reviews.length ? <ol className={styles.history}>{[...plan.reviews].sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()).map(r=><li key={r.id}>
        <div className={styles.heading}><h3>{label(r.progress ?? r.kind)}</h3><Stamp value={r.createdAt} timezone={plan.timezone}/></div>
        <p className={styles.prose}>{r.comment}</p>{r.nextAction && <p>Next action · {r.nextAction}</p>}
        {management && plan.canPrivate && r.privateNote && <p>Private note · {r.privateNote}</p>}
        {r.evidence.length>0 && <ul>{r.evidence.map(ref=><li key={ref.type+ref.id}>{label(ref.type)} · {sourceName(ref)}{sourceName(ref)!==ref.id && <> · <code>{ref.id}</code></>}</li>)}</ul>}
      </li>)}</ol> : <p className={s.emptyLine}>No reviews on this page.</p>}
      <ReviewPages href={href} current={cursor} next={plan.nextCursor} section="reviews"/>
    </section>
  </RecordPage>;
}
