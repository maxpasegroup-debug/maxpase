import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { randomUUID } from "node:crypto";
import { participantAccount } from "@server/services/nicejobs/participant-account";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ParticipantAccountForm } from "@client/app/app/nicejobs/participant-account-form";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import styles from "@client/app/app/nicejobs/overview.module.css";

export async function SupportRequests({
  userId,
  realm,
  base,
  staff = false,
  after,
  caseId, caseStatus, historyCursor,
}: {
  userId: string;
  realm: string;
  base: string;
  staff?: boolean;
  after?: string;
  caseId?: string; caseStatus?: string; historyCursor?: string;
}) {
  const result = await dashboardRead(() => participantAccount.list(userId, staff, after, caseStatus));
  const routing = staff ? await dashboardRead(() => participantAccount.routing(userId)) : null;
  const href = base + (staff ? "?view=participant-support-queue" : "?view=worker-help&topic=request");
  const queue = href + (staff && caseStatus ? "&caseStatus=" + encodeURIComponent(caseStatus) : "");
  const page = queue + (after ? "&after=" + encodeURIComponent(after) : "");
  const history = caseId ? await dashboardRead(() => participantAccount.history(userId, caseId, staff, historyCursor)) : null;
  const eventLabels: Record<string, string> = { request: "Request opened", reassign: "Reviewer changed", escalate: "Request escalated", resolve: "Request resolved" };
  return (
    <div className={styles.page}>
      {staff && <header><h1>Participant support</h1></header>}
      {routing?.status === "AVAILABLE" && (
        <section className={styles.card}>
          <h2>Route new requests</h2>
          <ParticipantAccountForm realm={realm} type="route" label="Save support routing">
            <TextField
              type="email"
              name="reviewerEmail"
              label="Preferred reviewer email"
              description="Leave empty to use the shared operations queue."
              defaultValue={routing.data}
            />
          </ParticipantAccountForm>
        </section>
      )}
      {!staff && (
        <section className={styles.card}>
          <h2>Contact support</h2>
          <ParticipantAccountForm realm={realm} type="request" label="Send request">
            <HiddenField name="key" value={randomUUID()} />
            <TextField name="subject" label="Subject" isRequired minLength={3} maxLength={100} />
            <TextAreaField name="message" label="How can we help?" isRequired minLength={10} maxLength={1500}
              description={realm === "jobs" ? "For payout questions, include the payment reference if available. Keep your bank account number and PIN private." : undefined} />
          </ParticipantAccountForm>
        </section>
      )}
      <section className={styles.card}>
        <h2>{staff ? "Participant support queue" : "My support requests"}</h2>
        {staff && <AdminTabNav aria-label="Support queue status">{[["", "Active"], ["OPEN", "Open"], ["ESCALATED", "Escalated"], ["RESOLVED", "Resolved"]].map(([status, name]) =>
          <span key={name}><Link href={href + (status ? "&caseStatus=" + status : "")} aria-current={(caseStatus ?? "") === status ? "page" : undefined}>{name}</Link>{" "}</span>)}</AdminTabNav>}
        {history && (history.status === "AVAILABLE" ? <section aria-label="Case history">
          <h3>History · {history.data.subject}</h3>
          {history.data.events.length ? <ol>{history.data.events.map(e => <li key={e.id}>
            {eventLabels[e.event]} · <time dateTime={e.date.toISOString()}>{e.date.toISOString().slice(0, 16).replace("T", " ")} UTC</time>{e.reason && <p>{e.reason}</p>}
          </li>)}</ol> : <p>No recorded changes.</p>}
          {history.data.next && <Link href={page + "&caseId=" + encodeURIComponent(caseId!) + "&historyCursor=" + encodeURIComponent(history.data.next)}>Older changes</Link>}
          <Link href={page}>Close history</Link>
        </section> : <Feedback>Case history unavailable.</Feedback>)}
        {result.status !== "AVAILABLE" ? (
          <Feedback>Support history is unavailable for this account.</Feedback>
        ) : result.data.length ? (
          result.data.slice(0, 25).map((r) => (
            <article className="my-4" key={r.id}>
              <h3>{r.subject}</h3>
              <small>
                {staff && r.assignedToUserId === userId && "Assigned to you · "}
                {r.status} · {r.createdAt.toISOString().slice(0, 10)}
              </small>
              <p>{r.message}</p>
              {r.response && <p>Support response · {r.response}</p>}
              <Link href={page + "&caseId=" + encodeURIComponent(r.id)} aria-label={`View case history for ${r.subject}`}>View case history</Link>
              {staff && r.status !== "RESOLVED" && <>
                <Disclosure title="Reassign reviewer"><ParticipantAccountForm type="reassign" realm={realm} label="Save reviewer">
                  <HiddenField name="id" value={r.id}/><HiddenField name="expectedAt" value={r.updatedAt.toISOString()}/>
                  <TextField type="email" label="Authorized reviewer email" name="reviewerEmail" description="Leave empty to return this request to the shared queue."/>
                  <TextField label="Reason" name="reason" isRequired minLength={3} maxLength={500}/>
                </ParticipantAccountForm></Disclosure>
                {r.status === "OPEN" && <Disclosure title="Escalate request"><ParticipantAccountForm type="escalate" realm={realm} label="Escalate">
                  <HiddenField name="id" value={r.id}/><HiddenField name="expectedAt" value={r.updatedAt.toISOString()}/>
                  <TextAreaField label="Reason for escalation" name="reason" isRequired minLength={3} maxLength={500}/>
                </ParticipantAccountForm></Disclosure>}
                <ParticipantAccountForm type="resolve" realm={realm} label="Respond and resolve">
                  <HiddenField name="id" value={r.id} />
                  <TextAreaField
                    label="Response to participant"
                    name="response"
                    isRequired
                    minLength={3}
                    maxLength={1500}
                  />
                </ParticipantAccountForm>
              </>}
            </article>
          ))
        ) : (
          <p>{staff && caseStatus ? "No "+caseStatus.toLowerCase()+" requests." : "No requests in this view."} {staff && caseStatus && <Link href={href}>View active requests</Link>}</p>
        )}
        {result.data && result.data.length > 25 && (
          <Link href={queue + "&after=" + encodeURIComponent(result.data[24].id)}>Older requests</Link>
        )}
      </section>
    </div>
  );
}
