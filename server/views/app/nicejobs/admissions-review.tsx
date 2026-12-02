import { Disclosure } from "@client/components/ui/disclosure";
import { Link } from "@client/components/ui/navigation";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { RecordsTable } from "@client/components/ui/records-table";
import { ChoiceField } from "@client/components/ui/choice-field";
import { adminHistory } from "@server/services/nicejobs/admin-history";
import { launchOpportunities } from "@server/services/nicejobs/in-house-opportunity";
import { HistoryFilters, historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { niceJobsSourceService } from "@server/services/nicejobs/source-events";
import { JobForm } from "@client/app/app/nicejobs/job-form";

export async function AdmissionsReview({ userId, realm, base, query = {} }: { userId: string; realm: string; base: string; query?: HistoryQuery }) {
  const input = historyInput(query, ["status", "evidence", "enquiry", "opportunity", "admissionQueue"]);
  const page = await adminHistory.admissions(userId, input);
  const records = page.records;
  const divisionId = typeof input.divisionId === "string" ? input.divisionId : undefined;
  const sources = await niceJobsSourceService.list(userId, { companyId: page.companyId, divisionId });
  return <section className="nj-workspace">
    <h1>Admission verification</h1>
    <Disclosure title="Record an admission">
    <p>Record only a genuine admission from the company platform. A separate authorized reviewer checks the evidence. Recording or verifying an admission does not credit a wallet or approve a payout.</p>
    <JobForm realm={realm} operation="admission-record" label="Record for independent review">
      <TextField name="token" isRequired maxLength={200} label="Referral token from the destination application" />
      <TextField name="enquiryId" maxLength={200} label="NiceJobs enquiry ID (optional)" description="Copy the ID from the participant’s enquiry in the Lead Pool to link it to this admission." />
      <TextField name="externalApplicationId" maxLength={200} label="External enquiry or application ID" />
      <TextField name="externalAdmissionId" isRequired maxLength={200} label="External admission ID" />
      <TextField name="eventReference" isRequired maxLength={200} label="Unique event reference" />
      <TextField name="evidenceReference" isRequired maxLength={200} label="Evidence reference" />
    </JobForm>
    </Disclosure>
    <h2>Admission history</h2>
    <HistoryFilters base={base} view="admissions" input={input} companyId={page.companyId} divisions={page.divisions}
      searchLabel="Admission ID, application ID or event reference">
      {input.admissionQueue ? <><HiddenField name="admissionQueue" value="pending"/><HiddenField name="status" value="PENDING_VERIFICATION"/><p>Pending verification queue</p></> : <ChoiceField name="status" label="Admission status" defaultValue={String(input.status ?? "")} options={[
        { value: "", label: "All statuses" }, { value: "PENDING_VERIFICATION", label: "Pending verification" },
        { value: "VERIFIED", label: "Verified" }, { value: "REJECTED", label: "Rejected" }, { value: "REVERSED", label: "Reversed" },
      ]}/>}
      <ChoiceField name="opportunity" label="Opportunity" defaultValue={String(input.opportunity ?? "")} options={[
        { value: "", label: "All opportunities" }, ...launchOpportunities.map(o => ({ value: o.code, label: o.name })),
      ]}/>
      <ChoiceField name="evidence" label="Company evidence" defaultValue={String(input.evidence ?? "")} options={[
        { value: "", label: "All evidence" }, { value: "LINKED", label: "Has a linked event" },
        { value: "VERIFIED", label: "Has a verified event" }, { value: "MISSING", label: "No linked events" },
      ]}/>
      {page.canFilterEnquiries && <ChoiceField name="enquiry" label="Participant enquiry" defaultValue={String(input.enquiry ?? "")}
        options={[{ value: "", label: "All admissions" }, { value: "LINKED", label: "Linked" }, { value: "UNLINKED", label: "Unlinked" }]}/>}
    </HistoryFilters>
    {records.length === 0 ? <Feedback>No admissions match these filters.</Feedback> : <div className="table-scroll" role="region" aria-label="Admission verification queue" tabIndex={0}>
      <RecordsTable className="business-table" label="Admission verification queue" columns={["Opportunity", "External admission", "Recorded (UTC)", "Status", "Verification details", "Decision"]}
        rows={records.map(row => ({ key: row.id, cells: [row.opportunity,
          <>{row.externalAdmissionId}{row.enquiryId && <p><Link href={base + "?" + new URLSearchParams({
            view: "lead-detail", control: "boss", companyId: page.companyId, divisionId: row.divisionId, leadId: row.enquiryId,
          })}>Open linked enquiry</Link></p>}</>, row.recordedAt.toISOString().slice(0, 10), row.status.replaceAll("_", " "),
          <details><summary>View evidence</summary><dl><dt>Admission record</dt><dd>{row.id}</dd>
            {row.externalApplicationId && <><dt>External application</dt><dd>{row.externalApplicationId}</dd></>}
            <dt>Recording event</dt><dd>{row.eventReference}</dd><dt>Evidence at intake</dt><dd>{row.evidenceReference}</dd>
            {row.verificationEvidenceReference && <><dt>Evidence for the decision</dt><dd>{row.verificationEvidenceReference}</dd></>}
            {row.verifiedAt && <><dt>Decision time (UTC)</dt><dd>{row.verifiedAt.toISOString()}</dd></>}</dl>
            {row.sourceEvents.length ? <><p>{row.moreEvents ? "Five most recent linked company events" : "Linked company events"}</p>
              <ul>{row.sourceEvents.map(e => <li key={e.id}>{e.eventType.replaceAll("_", " ")} · {e.status.replaceAll("_", " ")} · {e.receivedAt.toISOString().slice(0, 10)} UTC</li>)}</ul></> : <p>No linked company events.</p>}
          </details>,
          row.canVerify ? <><JobForm realm={realm} operation="admission-decide" id={row.id} label="Verify" confirm><HiddenField name="decision" value="VERIFIED" /><TextField name="evidenceReference" isRequired maxLength={200} label="Independent proof reference" /></JobForm><JobForm realm={realm} operation="admission-decide" id={row.id} label="Reject" confirm><HiddenField name="decision" value="REJECTED" /><TextField name="evidenceReference" isRequired maxLength={200} label="Reason and evidence reference" /></JobForm></> : row.status === "PENDING_VERIFICATION" ? "Another authorized reviewer must decide" : "Decision recorded",
        ] }))}/></div>}
    {page.nextCursor && <Link href={historyHref(base, "admissions", input, page.nextCursor)}>Older admissions</Link>}
    <h2>Opportunity capacity</h2>
    {sources.capacities.length === 0 ? <Feedback>No approved capacity configuration is available in this scope.</Feedback> : <div className="table-scroll" role="region" aria-label="Opportunity capacity" tabIndex={0}><RecordsTable className="business-table" label="Opportunity capacity" columns={["Opportunity", "Status", "Verified qualifying admissions", "Pending applications", "Remaining admissions", "Participants", "Remaining participant places"]}
      rows={sources.capacities.map(row => ({ key: row.id, cells: [row.title, row.status, row.confirmedAdmissions, row.pendingApplications, row.remainingAdmissions, row.participants, row.remainingParticipants] }))} /></div>}
    <h2>Company event connections</h2>
    <p>Connections require independent human approval and a matching private environment binding. No secret is entered here.</p>
    {sources.canManage && <JobForm realm={realm} operation="source-create" label="Save connection draft"><HiddenField name="companyId" value={sources.companyId}/><TextField name="name" isRequired maxLength={120} label="Source name" /><TextField name="credentialReference" placeholder="manual or env:YOUR_PRIVATE_SECRET" isRequired maxLength={104} label="Connection type or private secret reference" /></JobForm>}
    {sources.connections.filter(row => row.status === "ACTIVE" && row.credentialReference === "manual").map(row => <JobForm key={row.id} realm={realm} operation="source-manual" label={`Submit evidence from ${row.name} for review`} confirm><HiddenField name="connectionId" value={row.id}/><HiddenField name="companyId" value={sources.companyId}/><TextField name="eventId" isRequired maxLength={200} label="Unique event ID" /><ChoiceField name="eventType" required label="Event type"
      options={["ENQUIRY_CONFIRMED", "APPLICATION_CREATED", "APPLICATION_UPDATED", "ADMISSION_APPROVED", "PAYMENT_RECEIVED", "PAYMENT_REFUNDED", "ADMISSION_CANCELLED"].map(type => ({ value: type, label: type.replaceAll("_", " ") }))} /><TextField name="opportunityId" isRequired maxLength={200} label="Opportunity version ID" /><TextField name="referralToken" isRequired maxLength={200} label="Referral token" /><TextField name="occurredAt" isRequired placeholder="2026-11-06T09:00:00.000Z" label="Occurred at (ISO UTC)" /><TextField name="externalApplicationId" maxLength={200} label="External enquiry or application ID" /><TextField name="externalAdmissionId" maxLength={200} label="External admission ID" /><TextField name="externalTransactionId" maxLength={200} label="Transaction ID (payment/refund)" /><TextField name="amountMinor" inputMode="numeric" label="Amount in minor units (payment/refund)" /><TextField name="currency" maxLength={3} label="Currency (payment/refund)" /><TextField name="evidenceReference" isRequired maxLength={200} label="Evidence reference" /></JobForm>)}
    {sources.connections.map(row => <div key={row.id}><strong>{row.name}</strong> · {row.status} · connection ID {row.id}{row.status === "DRAFT" && row.creatorUserId !== userId && <JobForm realm={realm} operation="source-activate" id={row.id} label="Activate reviewed connection" confirm><TextField name="approvalReference" isRequired maxLength={200} label="Independent approval reference" /></JobForm>}</div>)}
    <h3>Signed company events</h3>
    <p>Webhook receipt is evidence awaiting review. A verified event does not issue an offer, confirm payment in a wallet, or authorize a payout.</p>
    {sources.events.length === 0 ? <Feedback>No company events have been received.</Feedback> : <div className="table-scroll" role="region" aria-label="Company event history" tabIndex={0}><RecordsTable className="business-table" label="Company event history" columns={["Type", "Application / admission", "Payment reference", "Received", "Status", "Review"]}
      rows={sources.events.map(row => ({ key: row.id, cells: [row.eventType.replaceAll("_", " "), row.externalApplicationId ?? row.externalAdmissionId ?? "Unmatched", <>{row.externalTransactionId ?? "—"}{row.amountMinor ? ` · ${row.currency} ${row.amountMinor} minor units` : ""}</>, <>{row.receivedAt.toISOString().slice(0, 10)} UTC</>, row.status.replaceAll("_", " "), row.status === "PENDING_REVIEW" && row.canReview ? <><JobForm realm={realm} operation="source-review" id={row.id} label="Verify evidence" confirm><HiddenField name="decision" value="VERIFIED"/><TextField name="evidenceReference" isRequired maxLength={200} label="Independent evidence reference" /></JobForm><JobForm realm={realm} operation="source-review" id={row.id} label="Reject evidence" confirm><HiddenField name="decision" value="REJECTED"/><TextField name="evidenceReference" isRequired maxLength={200} label="Reason / evidence reference" /></JobForm></> : row.status === "UNMATCHED" && sources.canManage ? <JobForm realm={realm} operation="source-reconcile" id={row.id} label="Reconcile referral" confirm><TextField name="referralToken" isRequired maxLength={200} label="Original referral token" /><TextField name="evidenceReference" isRequired maxLength={200} label="Evidence for attribution" /></JobForm> : "—"] }))} /></div>}
  </section>;
}
