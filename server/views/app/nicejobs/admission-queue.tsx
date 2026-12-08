import { ArrowRight, CalendarDays, CheckCheck, ChevronDown, CircleCheck, CircleX, Clock3, FolderSearch, Inbox, ListFilter, RotateCcw, Search } from "lucide-react";
import type { adminHistory } from "@server/services/nicejobs/admin-history";
import { launchOpportunities } from "@server/services/nicejobs/in-house-opportunity";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { historyHref, type HistoryQuery } from "./admin-history-filters";
import ui from "@client/app/app/nicejobs/admissions-review.module.css";

type Page = Awaited<ReturnType<typeof adminHistory.admissions>>;
const statuses: Record<string, { label: string; Icon: typeof Clock3; tone: string }> = {
  PENDING_VERIFICATION: { label: "Pending verification", Icon: Clock3, tone: "pending" },
  VERIFIED: { label: "Verified", Icon: CircleCheck, tone: "verified" },
  REJECTED: { label: "Rejected", Icon: CircleX, tone: "rejected" },
  REVERSED: { label: "Reversed", Icon: RotateCcw, tone: "reversed" },
};
const utcDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const utcTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

function AdmissionRow({ row, realm, enquiryHref }: { row: Page["records"][number]; realm: string; enquiryHref?: string }) {
  const status = statuses[row.status] ?? { label: row.status.replaceAll("_", " "), Icon: Inbox, tone: "default" };
  return <details className={ui.record}>
    <summary>
      <span className={ui.identity}><strong>{row.externalAdmissionId}</strong><span>{row.opportunity}</span></span>
      <span className={ui.date}><CalendarDays aria-hidden="true" size={14}/><time dateTime={row.recordedAt.toISOString()}>{utcDay.format(row.recordedAt)}</time></span>
      <span className={ui.badge} data-tone={status.tone}><status.Icon size={13} aria-hidden="true"/>{status.label}</span>
      <ChevronDown aria-hidden="true" size={17} className={ui.chevron}/>
    </summary>
    <div className={ui.detailGrid}>
      <section><h3>Admission evidence</h3>
        <dl className={ui.facts}>
          <div><dt>Admission record ID</dt><dd>{row.id}</dd></div>
          {row.externalApplicationId && <div><dt>External application ID</dt><dd>{row.externalApplicationId}</dd></div>}
          <div><dt>Recording event</dt><dd>{row.eventReference}</dd></div>
          <div><dt>Evidence at intake</dt><dd>{row.evidenceReference}</dd></div>
        </dl>
        {enquiryHref && <Link href={enquiryHref}>Open linked enquiry <ArrowRight size={14} aria-hidden="true"/></Link>}
        <h4>{row.moreEvents ? "Five most recent linked company events" : "Linked company events"}</h4>
        {row.sourceEvents.length ? <ul className={ui.linkedEvents}>{row.sourceEvents.map(event => <li key={event.id}>
          {event.eventType.toLowerCase().replaceAll("_", " ")} · {event.status.toLowerCase().replaceAll("_", " ")} · {utcDay.format(event.receivedAt)} UTC
        </li>)}</ul> : <p>No linked company events.</p>}
      </section>
      <section className={ui.decision}><h3><CheckCheck size={18} aria-hidden="true"/>Review decision</h3>
        {row.canVerify ? <JobForm realm={realm} operation="admission-decide" id={row.id} label="Record decision" confirm>
          <ChoiceField name="decision" required label="Decision" placeholder="Choose a decision" options={[{ value: "VERIFIED", label: "Verify admission" }, { value: "REJECTED", label: "Reject admission" }]}/>
          <TextField name="evidenceReference" isRequired maxLength={200} label="Independent evidence reference" description="For a rejection, include the reason with the reference."/>
        </JobForm> : <>
          <p>{row.status === "PENDING_VERIFICATION" ? "This admission needs a decision from another authorized reviewer." : status.label}</p>
          <dl className={ui.facts}>
            {row.verificationEvidenceReference && <div><dt>Decision evidence</dt><dd>{row.verificationEvidenceReference}</dd></div>}
            {row.verifiedAt && <div><dt>Decision time (UTC)</dt><dd>{utcTime.format(row.verifiedAt)}</dd></div>}
          </dl>
        </>}
      </section>
    </div>
  </details>;
}

function QueueFilters({ base, page, input, clearHref }: { base: string; page: Page; input: HistoryQuery; clearHref: string }) {
  const active = ["divisionId", "opportunity", "evidence", "enquiry"].filter(key => input[key]);
  return <Form method="get" action={base} className={ui.filters} aria-label="Filter admissions">
    <HiddenField name="view" value="admissions"/><HiddenField name="companyId" value={page.companyId}/>
    {input.admissionQueue && <HiddenField name="admissionQueue" value="pending"/>}
    {(input.status || input.admissionQueue) && <HiddenField name="status" value={input.admissionQueue ? "PENDING_VERIFICATION" : String(input.status)}/>}
    <div className={ui.search}>
      <TextField name="search" aria-label="Search admissions by admission ID, application ID or event reference" placeholder="Search by admission ID, application ID or event reference" defaultValue={String(input.search ?? "")} maxLength={200} startContent={<Search size={17} aria-hidden="true"/>}/>
      <Button className={ui.apply} type="submit">Apply</Button>
    </div>
    <details className={ui.filterOptions} open={active.length > 0}>
      <summary><ListFilter size={16} aria-hidden="true"/>More filters {active.length > 0 && <span>({active.length})</span>}<ChevronDown size={14} aria-hidden="true"/></summary>
      <div className={ui.filterGrid}>
        <ChoiceField name="divisionId" label="Division" defaultValue={String(input.divisionId ?? "")} options={[{ value: "", label: "All authorized divisions" }, ...page.divisions.map(d => ({ value: d.id, label: d.name }))]}/>
        <ChoiceField name="opportunity" label="Opportunity" defaultValue={String(input.opportunity ?? "")} options={[{ value: "", label: "All opportunities" }, ...launchOpportunities.map(o => ({ value: o.code, label: o.name }))]}/>
        <ChoiceField name="evidence" label="Company evidence" defaultValue={String(input.evidence ?? "")} options={[{ value: "", label: "All evidence" }, { value: "LINKED", label: "Has a linked event" }, { value: "VERIFIED", label: "Has a verified event" }, { value: "MISSING", label: "No linked events" }]}/>
        {page.canFilterEnquiries && <ChoiceField name="enquiry" label="Participant enquiry" defaultValue={String(input.enquiry ?? "")} options={[{ value: "", label: "Any enquiry status" }, { value: "LINKED", label: "Linked" }, { value: "UNLINKED", label: "Unlinked" }]}/>}
      </div>
    </details>
    {(input.search || input.opportunity || input.evidence || input.enquiry) && <Link href={clearHref} className={ui.clear}>Clear filters</Link>}
  </Form>;
}

export function AdmissionQueue({ realm, base, page, input }: { realm: string; base: string; page: Page; input: HistoryQuery }) {
  const href = (filters: HistoryQuery, cursor?: string) => historyHref(base, "admissions", { ...input, companyId: page.companyId, ...filters }, cursor);
  const selected = input.admissionQueue ? "PENDING_VERIFICATION" : typeof input.status === "string" ? input.status : "";
  const total = selected ? page.statusCounts[selected] ?? 0 : Object.values(page.statusCounts).reduce((sum, n) => sum + n, 0);
  const allHref = href({ admissionQueue: undefined, status: undefined });
  const clearHref = href({ search: undefined, opportunity: undefined, evidence: undefined, enquiry: undefined });
  const limited = Boolean(selected || input.cursor || input.search || input.evidence || input.opportunity || input.enquiry);
  return <>
    <nav className={ui.metrics} aria-label="Filter by admission status">
      {Object.entries(statuses).filter(([key]) => !input.admissionQueue || key === selected).map(([key, { Icon, label, tone }]) =>
        <Link key={key} data-tone={tone} href={href({ status: key })} aria-current={key === selected ? "page" : undefined} className={ui.metric}>
          <span className={ui.metricTop}><span className={ui.metricIcon}><Icon size={19} aria-hidden="true"/></span><strong>{(page.statusCounts[key] ?? 0).toLocaleString("en-IN")}</strong></span>
          <span>{label}</span>
        </Link>)}
    </nav>
    <section className={ui.panel} aria-labelledby="admission-queue-title">
      <header className={ui.panelHead}><div><h2 id="admission-queue-title">Review queue</h2><p>{total.toLocaleString("en-IN")} {total === 1 ? "admission" : "admissions"}{selected ? " · " + statuses[selected as keyof typeof statuses].label : " across all statuses"}</p></div>
        {selected && <Link href={allHref}>All admissions <ArrowRight size={15} aria-hidden="true"/></Link>}
      </header>
      <QueueFilters key={href({})} base={base} input={input} page={page} clearHref={clearHref}/>
      {page.records.length === 0 ? <div className={ui.empty}>
        {limited ? <FolderSearch aria-hidden="true"/> : <Inbox aria-hidden="true"/>}
        <h3>{limited ? "No matching admissions" : "No admissions yet"}</h3>
        <p>{limited ? "Try another search or change the filters." : "Recorded admissions will appear here for independent review."}</p>
      </div> : <div className={ui.records}>
        <div className={ui.columnLabels} aria-hidden="true"><span>Admission / opportunity</span><span>Recorded (UTC)</span><span>Status</span><span/></div>
        {page.records.map(row => <AdmissionRow key={row.id} realm={realm} row={row} enquiryHref={row.enquiryId ? base + "?" + new URLSearchParams({ view: "lead-detail", control: "boss", companyId: page.companyId, divisionId: row.divisionId, leadId: row.enquiryId }) : undefined}/>)}
      </div>}
      {(input.cursor || page.nextCursor) && <nav className={ui.pager} aria-label="Admission pages">{input.cursor && <Link href={href({})}>Latest admissions</Link>}{page.nextCursor && <Link href={href({}, page.nextCursor)}>Older admissions <ArrowRight size={14} aria-hidden="true"/></Link>}</nav>}
    </section>
  </>;
}
