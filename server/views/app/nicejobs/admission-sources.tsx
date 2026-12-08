import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Cable, Layers3, Radio } from "lucide-react";
import type { niceJobsSourceService } from "@server/services/nicejobs/source-events";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import ui from "@client/app/app/nicejobs/admissions-review.module.css";

type Sources = Awaited<ReturnType<typeof niceJobsSourceService.list>>;
const eventTypes = ["ENQUIRY_CONFIRMED", "APPLICATION_CREATED", "APPLICATION_UPDATED", "ADMISSION_APPROVED", "PAYMENT_RECEIVED", "PAYMENT_REFUNDED", "ADMISSION_CANCELLED"];
const words = (value: string) => value.toLowerCase().replaceAll("_", " ");

export function OpportunityCapacity({ sources }: { sources: Sources }) {
  return <section className={ui.panel}>
    <header className={ui.panelHead}><div><h2>Opportunity capacity</h2><p>Available admission and participant places by opportunity.</p></div></header>
    {sources.capacities.length === 0 && <div className={ui.empty}><Layers3 aria-hidden="true"/><h3>No capacity configured</h3><p>Opportunities with approved capacity will appear here.</p></div>}
    {sources.capacities.map(row => <article className={ui.sourceRow} key={row.id}>
      <div className={ui.rowTitle}><h3>{row.title}</h3><span className={ui.badge}>{words(row.status)}</span></div>
      <dl className={ui.facts}>
        <div><dt>Verified qualifying admissions</dt><dd>{row.confirmedAdmissions}</dd></div>
        <div><dt>Pending applications</dt><dd>{row.pendingApplications}</dd></div>
        <div><dt>Remaining admissions</dt><dd>{row.remainingAdmissions}</dd></div>
        <div><dt>Participants</dt><dd>{row.participants}</dd></div>
        <div><dt>Remaining participant places</dt><dd>{row.remainingParticipants}</dd></div>
      </dl>
    </article>)}
  </section>;
}

function ManualEvidence({ realm, companyId, connectionId }: { realm: string; companyId: string; connectionId: string }) {
  return <JobForm realm={realm} operation="source-manual" label="Submit evidence for review" confirm>
    <HiddenField name="connectionId" value={connectionId}/><HiddenField name="companyId" value={companyId}/>
    <TextField name="eventId" isRequired maxLength={200} label="Unique event ID"/>
    <ChoiceField name="eventType" required label="Event type" placeholder="Choose an event type" options={eventTypes.map(value => ({ value, label: words(value) }))}/>
    <TextField name="opportunityId" isRequired maxLength={200} label="Opportunity version ID"/>
    <TextField name="referralToken" isRequired maxLength={200} label="Referral token"/>
    <TextField name="occurredAt" isRequired placeholder="2026-11-06T09:00:00.000Z" label="Occurred at (ISO UTC)"/>
    <TextField name="externalApplicationId" maxLength={200} label="External enquiry or application ID"/>
    <TextField name="externalAdmissionId" maxLength={200} label="External admission ID"/>
    <TextField name="externalTransactionId" maxLength={200} label="Transaction ID (payment or refund)"/>
    <TextField name="amountMinor" inputMode="numeric" label="Amount in minor units (payment or refund)"/>
    <TextField name="currency" maxLength={3} label="Currency (payment or refund)"/>
    <TextField name="evidenceReference" isRequired maxLength={200} label="Evidence reference"/>
  </JobForm>;
}

export function CompanyEvents({ userId, realm, sources }: { userId: string; realm: string; sources: Sources }) {
  return <>
    <section className={ui.panel}>
      <header className={ui.panelHead}><div><h2>Signed company events</h2><p>Review incoming evidence and match events to admissions.</p></div></header>
      {sources.events.length === 0 && <div className={ui.empty}><Radio aria-hidden="true"/><h3>No company events received</h3><p>Events from connected sources will appear here for review.</p></div>}
      {sources.events.map(row => <details key={row.id} className={ui.event}>
        <summary><strong>{words(row.eventType)}</strong><span>{row.externalAdmissionId ?? row.externalApplicationId ?? "Unmatched"}</span><span className={ui.badge}>{words(row.status)}</span></summary>
        <div className={ui.sourceBody}>
          <dl className={ui.facts}>
            <div><dt>Received (UTC)</dt><dd>{row.receivedAt.toISOString().slice(0, 10)}</dd></div>
            {row.externalApplicationId && <div><dt>Application ID</dt><dd>{row.externalApplicationId}</dd></div>}
            {row.externalAdmissionId && <div><dt>Admission ID</dt><dd>{row.externalAdmissionId}</dd></div>}
            {row.externalTransactionId && <div><dt>Payment reference</dt><dd>{row.externalTransactionId}</dd></div>}
            {row.amountMinor !== null && <div><dt>Amount in minor units</dt><dd>{row.currency} {row.amountMinor}</dd></div>}
          </dl>
          {row.status === "PENDING_REVIEW" && row.canReview && <JobForm realm={realm} operation="source-review" id={row.id} label="Record evidence decision" confirm>
            <ChoiceField name="decision" required label="Evidence decision" placeholder="Choose a decision" options={[{ value: "VERIFIED", label: "Verify evidence" }, { value: "REJECTED", label: "Reject evidence" }]}/>
            <TextField name="evidenceReference" isRequired maxLength={200} label="Reason and independent evidence reference"/>
          </JobForm>}
          {row.status === "UNMATCHED" && sources.canManage && <JobForm realm={realm} operation="source-reconcile" id={row.id} label="Reconcile referral" confirm>
            <TextField name="referralToken" isRequired maxLength={200} label="Original referral token"/>
            <TextField name="evidenceReference" isRequired maxLength={200} label="Evidence for attribution"/>
          </JobForm>}
        </div>
      </details>)}
    </section>
    {sources.canManage && <section className={ui.panel}>
      <header className={ui.panelHead}><div><h2>Company event connections</h2><p>Manage sources and approve connections before they send evidence.</p></div><Cable aria-hidden="true"/></header>
      <NativeDisclosure title="Create a connection">
        <JobForm realm={realm} operation="source-create" label="Save connection draft">
          <HiddenField name="companyId" value={sources.companyId}/>
          <TextField name="name" isRequired maxLength={120} label="Source name"/>
          <TextField name="credentialReference" placeholder="manual or env:YOUR_PRIVATE_SECRET" isRequired maxLength={104} label="Connection type or private secret reference" description="Enter manual or the name of a private environment binding. Keep the secret value in the environment."/>
        </JobForm>
      </NativeDisclosure>
      {sources.connections.map(row => <details key={row.id} className={ui.event}>
        <summary><strong>{row.name}</strong><span className={ui.badge}>{words(row.status)}</span></summary>
        <div className={ui.sourceBody}>
          <dl className={ui.facts}><div><dt>Connection ID</dt><dd>{row.id}</dd></div></dl>
          {row.status === "DRAFT" && row.creatorUserId !== userId && <JobForm realm={realm} operation="source-activate" id={row.id} label="Activate reviewed connection" confirm>
            <TextField name="approvalReference" isRequired maxLength={200} label="Independent approval reference"/>
          </JobForm>}
          {row.status === "ACTIVE" && row.credentialReference === "manual" && <ManualEvidence realm={realm} companyId={sources.companyId} connectionId={row.id}/>}
        </div>
      </details>)}
    </section>}
  </>;
}
