import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import type { performanceService } from "@server/services/nicejobs/performance";
import { Anchor } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import { LeadCommand, type LeadField } from "@client/app/app/nicejobs/lead-form";
import { PerformanceEditor } from "@client/app/app/nicejobs/performance-form";
import { PerformanceSnapshotForm } from "@client/app/app/nicejobs/performance-snapshot-form";
import { formatUserTime } from "@client/lib/timezone";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/performance-records.module.css";

export type Href = (changes: Record<string, string | undefined>) => string;
export type EvidenceOptions = Awaited<ReturnType<typeof performanceService.evidenceOptions>>;
type Report = Awaited<ReturnType<typeof performanceService.detail>>;
type Evidence = Awaited<ReturnType<typeof performanceService.evidence>>;
type Frameworks = Awaited<ReturnType<typeof performanceService.options>>["frameworks"];
export const reason: LeadField = { name:"reason", label:"Reason", type:"textarea", required:true, maxLength:2000 };
const labels: Record<string,string> = { OJT:"OJT", SOP:"SOP", SOP_RECEIPT:"SOP receipt", OJT_COMPLETED:"OJT completed", SOP_ACKNOWLEDGED:"SOP acknowledged", FOLLOWUP:"Follow-up", NOT_AUTHORIZED:"Source access unavailable" };
export function label(key: string) {
  return labels[key] ?? (key.charAt(0) + key.slice(1).toLowerCase()).replaceAll("_"," ");
}
export function Badge({ value }: { value: string }) {
  return <span className={s.badge+" "+styles.badge} data-status={value}>{label(value)}</span>;
}
export function Stamp({ value, timezone }: { value: Date | string; timezone: string }) {
  return <time dateTime={new Date(value).toISOString()}>{formatUserTime(value,timezone)}</time>;
}
export function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <div><dt>{name}</dt><dd>{children}</dd></div>;
}
export function RecordPage({ title, context, status, back, children, navigation }: {
  title:string; context?: ReactNode; status?:string; back?:ReactNode; children:ReactNode; navigation?:ReactNode;
}) {
  return <section className={[s.page,layout.surface,styles.page].join(" ")}>
    <header className={s.heading}>{back}<div className={styles.heading}><h1>{title}</h1>{status && <Badge value={status}/>}</div>{context && <p>{context}</p>}</header>
    {children}{navigation}
  </section>;
}
export function ReviewPages({ href, current, next, section }: { href:Href; current?:string; next:string|null; section:string }) {
  if (!current && !next) return null;
  return <nav className={s.pager} aria-label={section==="feedback" ? "Feedback pages" : "Plan review pages"}>
    {current && <Anchor href={href({reviewCursor:undefined})+"#"+section}>First page</Anchor>}
    {next && <Anchor href={href({reviewCursor:next})+"#"+section}>Next page</Anchor>}
  </nav>;
}
export function PerformanceCommand({ realm, operation, data, title, fields, prompt }: {
  realm:string; operation:string; data:Record<string,unknown>; title:string; fields?:LeadField[]; prompt?:string;
}) {
  return <LeadCommand realm={realm} actionType="PERFORMANCE" command={{operation,idempotencyKey:randomUUID(),...data}} label={title} fields={fields} prompt={prompt}/>;
}
const number = new Intl.NumberFormat("en-IN",{ maximumSignificantDigits: 17 });
function quantity(value: number, unit: string) {
  return number.format(value)+(unit==="%" ? "%" : " "+unit);
}
function expected({metric}: Report["results"][number]) {
  const target = metric.target;
  if (!target) return "Not configured";
  const {min,max} = target;
  if (min!=null && max!=null) return quantity(min,metric.unit)+" to "+quantity(max,metric.unit);
  if (min!=null) return "At least "+quantity(min,metric.unit);
  if (max!=null) return "At most "+quantity(max,metric.unit);
  return "Not configured";
}

export function PerformanceReport({ report, management, realm, href, evidence, frameworks, cursor, navigation }: {
  report:Report; management:boolean; realm:string; href:Href; evidence:EvidenceOptions; frameworks:Frameworks; cursor?:string; navigation:ReactNode;
}) {
  const tz = report.timezone;
  const canStartPlan = management && report.canPip && report.results.some(row=>row.actual!=null && row.evidenceCount>0 && row.coverage!=="NOT_AUTHORIZED");
  const correctionFrameworks = frameworks.filter(f=>f.id===report.frameworkVersionId);
  const back = href({view:management?"performance":"worker-performance", snapshotId:undefined, reviewCursor:undefined, metricKey:undefined});
  return <RecordPage title="Performance report" status={report.status} context={report.name+" · "+report.job+" · "+report.division}
    back={<Anchor href={back}>Back to reports</Anchor>} navigation={navigation}>
    <section className={s.panel+" "+layout.priority}><h2>{report.framework}</h2>
      <dl className={s.facts+" "+styles.facts}>
        <Fact name="Period start"><Stamp value={report.periodStart} timezone={tz}/></Fact>
        <Fact name="Period end (exclusive)"><Stamp value={report.periodEnd} timezone={tz}/></Fact>
      </dl><Disclosure title="Report details"><dl className={s.facts+" "+styles.facts}>
        <Fact name="Generated"><Stamp value={report.generatedAt} timezone={tz}/></Fact>
        <Fact name="Versions">Framework v{report.frameworkVersion} · Job v{report.jobVersion} · Report revision {report.revision}</Fact>
        {management && report.correctionReason && <Fact name="Correction reason">{report.correctionReason}</Fact>}
      </dl></Disclosure></section>
    <nav aria-label="Report sections" className={layout.toolbar}><Anchor href="#measures">Measures</Anchor><Anchor href="#attention">Attention</Anchor><Anchor href="#feedback">Feedback</Anchor></nav>
    <section id="measures" className={s.group}><h2>Measures</h2>
      {!report.results.length && <p className={s.empty}>No measures are visible in this report.</p>}
      {report.results.map(result=>{
        const {metric} = result;
        const restricted = result.coverage==="NOT_AUTHORIZED";
        const trend = report.trends.find(t=>t.key===metric.key);
        const varianceUnit = metric.method==="PERCENTAGE" ? "percentage points" : metric.unit;
        return <article id={metric.key} key={metric.key} className={s.panel}>
          <header className={styles.heading}><h3>{metric.name}</h3><Badge value={result.status}/></header>
          <p>{metric.description}</p>
          <dl className={styles.comparison}><Fact name="Actual">{result.actual==null ? "Not measured" : quantity(result.actual,metric.unit)}</Fact>
            <Fact name="Expected">{expected(result)}</Fact><Fact name="Variance">{result.variance==null ? "Not measured" : quantity(result.variance,varianceUnit)}</Fact></dl>
          <dl className={s.facts+" "+styles.facts}><Fact name="Trend">{trend ? label(trend.status) : "Insufficient data"}</Fact>
            <Fact name="Coverage">{label(result.coverage)}</Fact><Fact name="Source">{label(metric.source)}</Fact><Fact name="Calculation">{result.calculation}</Fact>
            {result.denominator!=null && <Fact name="Denominator">{number.format(result.denominator)}</Fact>}</dl>
          {restricted ? <p className={s.emptyLine}>Source records are unavailable for this measure.</p> :
            <Disclosure title={"Recorded evidence ("+result.evidence.length+")"}><div className={layout.stack}>
              <p>{result.evidenceCount} source {result.evidenceCount===1 ? "record" : "records"} at generation{result.sampled ? " · Sample shown" : ""}.</p>
              {result.evidenceAccess==="SOME_REFERENCES_UNAVAILABLE" && <p>Some source records are no longer available to you.</p>}
              {result.evidence.length ? <ul className={styles.references}>{result.evidence.map(ref=>{
                const source = evidence.choices.find(c=>c.type===ref.type && c.id===ref.id);
                const destination = href({view:management?"performance-evidence":"worker-performance-evidence",evidenceType:ref.type,evidenceId:ref.id,metricKey:metric.key});
                return <li key={ref.type+ref.id}><Anchor href={destination}>{source?.name ?? ref.id}</Anchor> <small>{label(ref.type)}</small></li>;
              })}</ul> : <p>No source links are available for this measure.</p>}</div></Disclosure>}
          {management && report.permissions["attention.manage"] && result.evidenceCount>0 && !restricted && ["ATTENTION","BELOW_EXPECTATION"].includes(result.status) && !report.attention.some(f=>f.metricKey===metric.key) &&
            <Disclosure title="Record attention for this metric"><PerformanceCommand {...{realm}} operation="FLAG" data={{snapshotId:report.id,metricKey:metric.key}} title="Record attention" fields={[reason]}/></Disclosure>}
        </article>;
      })}</section>
    <section id="attention" className={s.panel}><h2>Attention and next steps</h2>
      {report.attention.length ? <ol className={styles.history}>{report.attention.map(flag=><li key={flag.id}>
        <div className={styles.heading}><h3>{report.results.find(r=>r.metric.key===flag.metricKey)?.metric.name ?? flag.metricKey}</h3><Badge value={flag.status}/></div>
        <p className={styles.prose}>{flag.reason}</p>{flag.resolution && <p>{flag.resolution}</p>}
        {management && report.permissions["attention.manage"] && flag.status==="OPEN" &&
          <Disclosure title="Resolve attention"><PerformanceCommand {...{realm}} operation="FLAG_RESOLVE" data={{flagId:flag.id,revision:flag.revision}} title="Resolve attention" fields={[reason]}/></Disclosure>}
      </li>)}</ol> : <p className={s.emptyLine}>No attention flags have been recorded.</p>}</section>
    <section id="feedback" className={s.panel}><h2>Manager feedback and support</h2>
      {management && report.permissions.review && <Disclosure title="Review performance"><PerformanceCommand {...{realm}} operation="REVIEW" data={{snapshotId:report.id}} title="Save review" fields={[
        {name:"feedback",label:"Worker feedback",type:"textarea",required:true,maxLength:2000}, {name:"followup",label:"Support or next action",type:"textarea",maxLength:2000},
        ...(report.permissions.private ? [{name:"privateNote",label:"Private management note",type:"textarea" as const,maxLength:2000}] : []),
        {name:"released",label:"Release feedback to worker",type:"checkbox"}, {name:"supportTaskId",label:"Existing support task",type:"select",choices:evidence.choices.filter(e=>e.type==="TASK")},
      ]}/></Disclosure>}
      {report.reviews.length ? <ol className={styles.history}>{report.reviews.map(review=><li key={review.id}>
        <div className={s.secondary}><Stamp value={review.createdAt} timezone={tz}/> · {review.released?"Released to worker":"Management only"}</div>
        <p className={styles.prose}>{review.feedback}</p><dl className={s.facts+" "+styles.facts}>
          {review.followup && <Fact name="Next action">{review.followup}</Fact>}
          {review.supportTaskId && <Fact name="Support task">{evidence.choices.find(e=>e.type==="TASK" && e.id===review.supportTaskId)?.name ?? review.supportTaskId}</Fact>}
          {management && report.permissions.private && review.privateNote && <Fact name="Private note">{review.privateNote}</Fact>}
          {review.acknowledgedAt && <Fact name="Acknowledged"><Stamp value={review.acknowledgedAt} timezone={tz}/></Fact>}</dl>
        {!management && review.released && !review.acknowledgedAt && <PerformanceCommand {...{realm}} operation="FEEDBACK_ACK" data={{reviewId:review.id}} title="Acknowledge feedback"/>}
      </li>)}</ol> : <p className={s.emptyLine}>No feedback on this page.</p>}
      <ReviewPages href={href} current={cursor} next={report.reviewNextCursor} section="feedback"/>
    </section>
    {management && (canStartPlan || report.permissions.generate) && <section className={s.panel}><h2>Report actions</h2>
      {canStartPlan && <Disclosure title="Create an improvement plan"><PerformanceEditor realm={realm} mode="PIP" command={{operation:"PIP_CREATE",idempotencyKey:randomUUID(),snapshotId:report.id}}
        managers={evidence.managers} evidence={evidence.choices} canPrivate={report.canPipPrivate}/></Disclosure>}
      {report.permissions.generate && (correctionFrameworks.length ? <Disclosure title="Correct this historical report"><PerformanceSnapshotForm realm={realm} requestId={randomUUID()}
        workers={[{id:report.assignmentId,name:report.name}]} frameworks={correctionFrameworks}
        correction={{id:report.id,assignmentId:report.assignmentId,frameworkVersionId:report.frameworkVersionId,start:report.periodStart.toISOString(),end:report.periodEnd.toISOString()}}/></Disclosure> : <p className={s.emptyLine}>The framework for this correction is unavailable in the current scope.</p>)}
    </section>}
  </RecordPage>;
}

const evidenceFields: Record<string,string> = {
  title:"Title", name:"Name", purpose:"Purpose", key:"Training item", description:"Description", phase:"Training phase", status:"Status",
  priority:"Priority", source:"Source", workflowInstance:"Workflow state", version:"SOP version", number:"Version number", currentState:"Current state",
  dueDate:"Due", completionDate:"Completed", scheduledAt:"Scheduled", completedAt:"Completed", submittedAt:"Submitted", reportDate:"Report date",
  acknowledgedAt:"Acknowledged", readAt:"Read", resolvedAt:"Resolved", createdAt:"Created", nextAction:"Next action", revision:"Revision",
  notes:"Notes", outcome:"Outcome", reason:"Reason",
};
function evidenceValue(key:string, value:unknown):ReactNode {
  if (value==null || value==="") return "Not recorded";
  if (value instanceof Date) return <time dateTime={value.toISOString()}>{value.toLocaleString("en-GB",{
    day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"UTC",
    ...(value.getUTCMilliseconds() ? {fractionalSecondDigits:3 as const} : {}),
  })} UTC</time>;
  if (key==="reportDate" && typeof value==="string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return <time dateTime={value}>{new Date(value+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})}</time>;
  if (typeof value==="object") {
    const fields = Object.entries(value);
    if (!fields.length) return "Not recorded";
    if (key==="workflowInstance") return evidenceValue("currentState",fields.find(([k])=>k==="currentState")?.[1]);
    if (key==="currentState") return evidenceValue("name",fields.find(([k])=>k==="name")?.[1]);
    return <dl className={s.facts}>{fields.map(([k,v])=><Fact key={k} name={evidenceFields[k]??k}>{evidenceValue(k,v)}</Fact>)}</dl>;
  }
  return typeof value==="string" && ["priority","source","status","phase"].includes(key) ? label(value) : String(value);
}
export function PerformanceEvidence({ evidence, back }: { evidence:Evidence; back:string }) {
  const fields = Object.entries(evidence.record);
  const title = fields.find(([k,v])=>["title","name","purpose","reason","key"].includes(k) && typeof v==="string" && v);
  const status = fields.find(([k])=>k==="status")?.[1];
  const narrative = new Set(["description","notes","outcome","nextAction"]);
  const facts = fields.filter(([k])=>k!==title?.[0] && k!=="status" && !narrative.has(k));
  const notes = fields.filter(([k])=>narrative.has(k));
  return <RecordPage title={title ? String(title[1]) : label(evidence.type)+" evidence"} status={typeof status==="string"?status:undefined}
    context={"Performance evidence · "+label(evidence.type)} back={<Anchor href={back}>Back to report</Anchor>}>
    <section className={s.panel+" "+layout.priority}><h2>Source record</h2>
      <dl className={s.facts+" "+styles.facts}>{facts.map(([k,v])=><Fact name={evidenceFields[k]??k} key={k}>{evidenceValue(k,v)}</Fact>)}</dl>
      {!fields.length && <p className={s.emptyLine}>No source details are available.</p>}</section>
    {notes.length>0 && <section className={s.panel}><h2>Recorded details</h2>{notes.map(([k,v])=><div className={layout.stack} key={k}>
      <h3>{evidenceFields[k]}</h3><p className={styles.prose}>{evidenceValue(k,v)}</p></div>)}</section>}
  </RecordPage>;
}
