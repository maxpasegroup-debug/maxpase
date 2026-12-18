import { randomUUID } from "node:crypto";
import { ArrowLeft, BookOpen, Inbox } from "lucide-react";
import type { knowledgeService } from "@server/services/nicejobs/knowledge";
import { resourceKinds } from "@server/services/nicejobs/knowledge-input";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Feedback } from "@client/components/ui/feedback";
import { ContentPreview } from "@client/app/app/nicejobs/content-preview";
import { LeadCommand } from "@client/app/app/nicejobs/lead-form";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { formatUserTime } from "@client/lib/timezone";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/knowledge-records.module.css";

type Query = Record<string, string | string[] | undefined>;
type List = Awaited<ReturnType<typeof knowledgeService.list>>;
type Detail = Awaited<ReturnType<typeof knowledgeService.detail>>;
const origins = {
  "worker-resources": "resources", "worker-messages": "messages", "worker-sops": "work instructions",
  "share-resources": "Job materials", "job-space": "job resources", search: "search results",
};
type Origin = keyof typeof origins;
const filters = ["search", "priority", "resourceType", "required", "unread", "status", "category"];
const scope = ["assignmentId", "organizationId", "companyId", "divisionId"];
const read = (query: Query, key: string) => typeof query[key] === "string" ? query[key] : undefined;
const pick = (query: Query, keys: string[]) => Object.fromEntries(keys.flatMap(key => {
  const value = read(query, key);
  return value ? [[key, value]] : [];
}));
const label = (value: string) => value === "PDF" || value === "SOP" ? value : value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
const options = (all: string, values: readonly string[]) => [{ value: "", label: all }, ...values.map(value => ({ value, label: label(value) }))];

function paths(base: string, query: Query, kind: string) {
  const source = read(query, "from") ?? read(query, "view") ?? "";
  const origin: Origin = Object.hasOwn(origins, source) ? source as Origin
    : kind === "COMMUNICATION" ? "worker-messages" : kind === "SOP" ? "worker-sops" : query.assignmentId ? "share-resources" : "worker-resources";
  const fields = { ...pick(query, scope), ...(origin === "share-resources" && query.tool === origin && pick(query, ["job", "tool", "application"])), ...(origin === "job-space" && { ...pick(query, ["reference"]), tab: "resources" }) };
  const filterFields = pick(query, filters);
  const defaultKind = origin === "worker-sops" ? "SOP" : origin === "worker-messages" ? "COMMUNICATION" : "RESOURCE";
  const listKind = read(query, "listKind") ?? (query.view === "knowledge-detail" ? defaultKind : kind);
  const alternateKind = listKind !== defaultKind && ["RESOURCE", "SOP", "COMMUNICATION"].includes(listKind);
  const listParams = { view: origin, ...fields, ...(alternateKind && { kind: listKind }) };
  const href = (params: Record<string,string>) => base + "?" + new URLSearchParams(params);
  const list = (cursor?: string) => href({ ...listParams, ...filterFields, ...(cursor && { cursor }) });
  return { origin, listParams, list, filtered: Object.keys(filterFields).length > 0, clear: href(listParams),
    detail: (versionId: string, recordKind: string) => href({ ...fields, ...filterFields, ...pick(query, ["cursor"]),
      view: "knowledge-detail", versionId, kind: recordKind, from: origin, ...(alternateKind && { listKind }) }),
  };
}

export function knowledgeDetailHref(base: string, query: Query, versionId: string, kind: string) {
  return paths(base, query, kind).detail(versionId, kind);
}

function Stamp({ date, zone }: { date: Date; zone: string }) {
  return <time dateTime={date.toISOString()}>{formatUserTime(date, zone)}</time>;
}

function Receipt({ required, receipt, showRead }: {
  required: boolean; receipt?: { readAt: Date | null; acknowledgedAt: Date | null }; showRead: boolean;
}) {
  return <>{showRead && <span className={s.badge} data-tone={receipt?.readAt ? undefined : "new"}>{receipt?.readAt ? "Read" : "Unread"}</span>}
    {required && <span className={s.badge} data-tone={receipt?.acknowledgedAt ? "success" : "attention"}>{receipt?.acknowledgedAt ? "Acknowledged" : "Acknowledgement required"}</span>}</>;
}

export function KnowledgeList({ base, query, kind, list }: { base: string; query: Query; kind: string; list: List }) {
  const messages = kind === "COMMUNICATION", procedure = kind === "SOP";
  const noun = messages ? "messages" : procedure ? "work instructions" : "resources";
  const title = messages ? "My messages" : procedure ? "Work instructions" : "Work resources";
  const nav = paths(base, query, kind), embedded = nav.origin === "job-space";
  const Heading = embedded ? "h2" : "h1", CardHeading = embedded ? "h3" : "h2";
  const Icon = messages ? Inbox : BookOpen;
  return <section className={[s.page, layout.surface, styles.workspace].join(" ")}>
    <header className={s.heading}><Heading>{title}</Heading><p>{messages ? "Read updates for your assignment and acknowledge messages that need a response." : "Find published material and instructions for your assignment."}</p></header>
    <Form key={nav.list()} action={base} method="get" className={s.filters} aria-label={'Filter ' + noun}>
      {Object.entries(nav.listParams).map(([name,value]) => <HiddenField key={name} name={name} value={value}/>)}
      {read(query,"status") && <HiddenField name="status" value={read(query,"status")}/>}
      <TextField name="search" type="search" label={messages ? "Search messages" : "Search materials"} defaultValue={read(query, "search")} maxLength={200}/>
      {!messages && !procedure && <ChoiceField name="resourceType" label="Resource type" defaultValue={read(query, "resourceType")} options={options("All types", resourceKinds)}/>}
      <ChoiceField name="priority" label="Priority" defaultValue={read(query,"priority")} options={options("All priorities", ["LOW","NORMAL","HIGH","CRITICAL"])}/>
      <div className={styles.checks}>
        {messages && <Checkbox name="unread" value="true" defaultSelected={query.unread === "true"}>Unread only</Checkbox>}
        <Checkbox name="required" value="true" defaultSelected={query.required === "true"}>Acknowledgement required</Checkbox>
      </div>
      <div className={s.actions}><Button type="submit" color="primary">Apply filters</Button>{nav.filtered && <Link href={nav.clear}>Clear filters</Link>}</div>
    </Form>
    {list.records.length ? <div className={messages ? s.group : styles.cards}>{list.records.map(row =>
      <article key={row.id} className={s.panel} data-unread={messages && !row.receipts[0]?.readAt || undefined}>
        <div className={styles.meta}><span>{messages ? "Message" : row.resourceType ? label(row.resourceType) : "Procedure"} · Version {row.number}</span>
          <span className={s.badge} data-tone={row.priority === "CRITICAL" ? "urgent" : row.priority === "HIGH" ? "attention" : undefined}>{label(row.priority)} priority</span></div>
        <CardHeading><Link href={nav.detail(row.id, row.content.kind)}>{row.title}</Link></CardHeading>
        {row.summary && <p>{row.summary}</p>}
        <div className={styles.meta}><span>{label(row.status)}</span><span>{row.job?.code ?? row.jobVersion?.title ?? label(row.audience)}</span>
          <span>Updated <Stamp date={row.updatedAt} zone={list.timezone}/></span></div>
        {(messages || row.requiredAck) && <div className={s.titleRow}><Receipt required={row.requiredAck} receipt={row.receipts[0]} showRead={messages}/></div>}
      </article>)}</div> : <section className={s.empty} role="status"><Icon aria-hidden="true"/><CardHeading>{query.cursor ? "No more " + noun : nav.filtered ? "No matching " + noun : "No " + noun + " yet"}</CardHeading>
      <p>{query.cursor ? "Return to the first page to see current records." : nav.filtered ? "Try a different search or clear the filters." : "Published " + noun + " available to your assignment will appear here."}</p></section>}
    {(query.cursor || list.nextCursor) && <nav className={s.pager} aria-label={title + " pages"}>
      {query.cursor && <Link href={nav.list()}>First page</Link>}{list.nextCursor && <Link href={nav.list(list.nextCursor)}>Next page</Link>}
    </nav>}
  </section>;
}

export function KnowledgeRecord({ base, realm, query, detail }: { base: string; realm: string; query: Query; detail: Detail }) {
  const v = detail.version, kind = v.content.kind, receipt = detail.receipts[0], time = (date: Date) => <Stamp date={date} zone={detail.timezone}/>;
  const nav = paths(base, query, kind);
  const action = (operation: string, name: string, prompt: string) => <LeadCommand realm={realm} actionType="KNOWLEDGE"
    command={{ operation, versionId: v.id, assignmentId: read(query, "assignmentId"), idempotencyKey: randomUUID() }} label={name} prompt={prompt}/>;
  const message = kind === "COMMUNICATION", procedure = kind === "SOP";
  return <section className={[s.page, layout.surface, styles.workspace].join(" ")}>
    <Link className={s.back} href={nav.list(read(query, "cursor"))}><ArrowLeft size={16} aria-hidden="true"/>Back to {origins[nav.origin]}</Link>
    <header className={s.heading}><p>{message ? "Message" : procedure ? "Work instruction" : label(v.resourceType ?? "RESOURCE")} · Version {v.number}</p>
      <h1>{v.title}</h1>{v.summary && <p>{v.summary}</p>}
      <div className={s.titleRow}><span className={s.badge}>{label(v.status)}</span><span className={s.badge} data-tone={v.priority === "CRITICAL" ? "urgent" : v.priority === "HIGH" ? "attention" : undefined}>{label(v.priority)} priority</span>
        <Receipt required={v.requiredAck} receipt={receipt} showRead/></div></header>
    {(v.purpose || v.body || v.url || kind === "RESOURCE") && <section className={s.panel}><h2>{message ? "Message" : procedure ? "Purpose" : "Resource content"}</h2>
      {v.purpose && <p className={s.evidence}>{v.purpose}</p>}{v.body && <p className={s.evidence}>{v.body}</p>}
      {v.url && <Anchor className={s.hub} href={v.url} target="_blank" rel="noopener noreferrer">Open resource in a new tab</Anchor>}
      {detail.privateStorage === "NOT_CONFIGURED" && <Feedback tone="warning">Private file access is not configured.</Feedback>}
      {detail.file && detail.privateStorage !== "NOT_CONFIGURED" && <ContentPreview realm={realm} base={base} versionId={v.id} management={false} filename={detail.file.filename} mime={detail.file.mime} captions={v.captions} transcript={v.transcript}/>}
      {kind === "RESOURCE" && <p className={s.secondary}>{v.resourceType !== "CUSTOMER_MATERIAL" ? "For internal training and operations." : v.status === "PUBLISHED" && v.current && v.reviewedAt && v.publishedAt ? "Approved customer-sharing material" : "Customer sharing is unavailable for this version."}</p>}
      {detail.customerMaterial && <ResourceShare material={detail.customerMaterial}/>}
    </section>}
    {!!v.steps.length && <section className={s.group}><h2>Procedure steps</h2><ol className={styles.steps}>{v.steps.map((step,index) =>
      <li className={s.panel} key={step.id}><h3>{index + 1}. {step.title}</h3><p className={s.evidence}>{step.instruction}</p>
        {step.checklist && <p><strong>Checklist</strong><br/>{step.checklist}</p>}{step.warning && <Feedback tone="warning"><strong>Warning</strong><br/>{step.warning}</Feedback>}
        {step.escalation && <p><strong>When to escalate</strong><br/>{step.escalation}</p>}{step.task && <p>Related task · {step.task.title}</p>}
        {step.resource && <Link href={nav.detail(step.resource.id, "RESOURCE")}>{step.resource.title}</Link>}</li>)}</ol></section>}
    <section className={s.panel}><h2>Your response</h2><dl className={s.facts}>
      <div><dt>Read</dt><dd>{receipt?.readAt ? time(receipt.readAt) : "Unread"}</dd></div>
      <div><dt>Acknowledgement</dt><dd>{receipt?.acknowledgedAt ? time(receipt.acknowledgedAt) : v.requiredAck ? "Required for this version" : "Optional"}</dd></div>
      {receipt?.archivedAt && <div><dt>Archived from inbox</dt><dd>{time(receipt.archivedAt)}</dd></div>}</dl>
      <div className={styles.commands}>
        {v.requiredAck && !receipt?.acknowledgedAt && detail.canAck && action("ACK","Acknowledge this version", "Confirm that you have read and acknowledge this version.")}
        {!receipt?.readAt && action("READ","Mark read","Mark this version as read?")}
        {message && detail.canAck && !receipt?.archivedAt && (!v.requiredAck || receipt?.acknowledgedAt) && action("INBOX_ARCHIVE","Archive from my inbox","Remove this message from your inbox?")}
      </div>
      {v.requiredAck && !receipt?.acknowledgedAt && !detail.canAck && <p className={s.secondary}>This version requires acknowledgement. Your account has read access only.</p>}
      {message && v.requiredAck && !receipt?.acknowledgedAt && detail.canAck && <p className={s.secondary}>Acknowledge this version to archive the message.</p>}
    </section>
    <section className={s.panel}><h2>Version details</h2><dl className={s.facts}>
      <div><dt>Effective</dt><dd>{v.effectiveAt ? time(v.effectiveAt) : "On publication"}</dd></div>
      <div><dt>Review date</dt><dd>{v.reviewAt ? time(v.reviewAt) : "Not scheduled"}</dd></div>
      {v.expiresAt && <div><dt>Expires</dt><dd>{time(v.expiresAt)}</dd></div>}
      {detail.relatedJob && <div><dt>Job code</dt><dd>{detail.relatedJob.code}</dd></div>}
      {detail.relatedJobVersion && <div><dt>Job version</dt><dd>{detail.relatedJobVersion.title} · v{detail.relatedJobVersion.number}</dd></div>}
    </dl></section>
    {(v.related || detail.relatedSops.length > 0) && <section className={s.panel}><h2>Related procedures</h2>{[...(v.related ? [v.related] : []), ...detail.relatedSops].map(record =>
      <Link key={record.id} href={nav.detail(record.id,"SOP")}>{record.title} · v{record.number}</Link>)}</section>}
  </section>;
}

export function KnowledgeUnavailable({ base, query, kind, message }: { base: string; query: Query; kind: string; message?: string }) {
  const nav = paths(base, query, kind);
  return <section className={s.page}><header className={s.heading}><h1>Content unavailable</h1></header>
    <section className={s.empty}><Feedback tone="warning">{message || "This content is unavailable for your account or assignment."}</Feedback>
      <Link href={query.versionId ? nav.list(read(query,"cursor")) : nav.clear}>{query.versionId ? "Back to " + origins[nav.origin] : "Reset filters"}</Link>
      <Link href={base + "?view=my-day"}>Back to My Day</Link></section></section>;
}
