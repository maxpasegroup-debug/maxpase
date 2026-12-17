import { CalendarClock, Download } from "lucide-react";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Checkbox } from "@client/components/ui/primitives";
import { TextAreaField } from "@client/components/ui/form-fields";
import { Anchor } from "@client/components/ui/navigation";
import { RecruitmentCommand } from "@client/app/app/nicejobs/recruitment-command";
import type { recruitmentService } from "@server/services/nicejobs/recruitment";
import styles from "@client/app/app/nicejobs/applicant-applications.module.css";

type Offer = Awaited<ReturnType<typeof recruitmentService.detail>>["offers"][number];
const termFields = { company: "Legal employer", division: "Business area", jobTitle: "Role", jobVersion: "Job version",
  classification: "Classification", engagement: "Engagement", startDate: "Start date", expectations: "Responsibilities",
  trainingRequirements: "Training", restLeave: "Rest and leave", exitConditions: "Exit conditions", terms: "Terms" };
const statusLabels: Record<string, string> = { ISSUED: "Ready to review", VIEWED: "Reviewed", ACCEPTED: "Accepted",
  DECLINED: "Declined", EXPIRED: "Expired", WITHDRAWN: "Withdrawn", SUPERSEDED: "Superseded" };
function readable(value: string) {
  const words = value.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ApplicantOffer({ offer, realm, reference, revision, date, downloadHref }: {
  offer: Offer; realm: string; reference: string; revision: number; date: (value: Date | null) => string; downloadHref: string;
}) {
  const { snapshot, status, active, expired } = offer;
  const actionable = active && !expired && ["ISSUED", "VIEWED"].includes(status);
  const command = { reference, revision, offerReference: offer.reference, recordRevision: offer.revision };
  const facts = [["Pay", snapshot.compensation], ["Duration", snapshot.programmeDuration], ["Incentive", snapshot.incentives], ["Bonus", snapshot.bonus]]
    .filter(([, value]) => value != null && value !== "");
  return <article className={styles.offer}>
    <header className={styles.offerHead}>
      <div><h2>Your offer</h2><p>{String(snapshot.jobTitle || snapshot.title)} · Version {offer.number}</p></div>
      <span className={styles.status} data-state={status}>{expired && ["ISSUED", "VIEWED"].includes(status) ? "Expired" : statusLabels[status] ?? readable(status)}</span>
    </header>
    {facts.length > 0 && <dl className={styles.offerFacts}>{facts.map(([label, value]) => <div key={String(label)}>
      <dt>{String(label)}</dt><dd>{String(value)}</dd></div>)}</dl>}
    {offer.expiresAt && actionable && <p className={styles.offerDeadline}><CalendarClock size={16} aria-hidden="true"/>Respond by {date(offer.expiresAt)}</p>}
    <NativeDisclosure title="Read full offer terms">
      <dl className={styles.details}>{Object.entries(termFields).map(([key, label]) => {
        const value = snapshot[key];
        if (value == null || value === "") return null;
        return <div key={key}><dt>{label}</dt><dd>{["classification", "engagement"].includes(key) ? readable(String(value)) : String(value)}</dd></div>;
      })}{offer.issuedAt && <div><dt>Issued</dt><dd>{date(offer.issuedAt)}</dd></div>}
        {offer.expiresAt && <div><dt>Valid until</dt><dd>{date(offer.expiresAt)}</dd></div>}
        {offer.acceptedAt && <div><dt>Accepted</dt><dd>{date(offer.acceptedAt)}</dd></div>}</dl>
      {snapshot.preOffer && <section><h3>Recorded policy agreement</h3>
        <p>Orientation completed {snapshot.preOffer.orientationCompletedAt}</p><p>Policies agreed {snapshot.preOffer.policiesAcceptedAt}</p>
        {snapshot.preOffer.policies.map((policy: { key: string; title: string; version: string; text: string }) =>
          <div key={policy.key}><h4>{policy.title} · {policy.version}</h4><p>{policy.text}</p></div>)}</section>}
      {actionable && status === "ISSUED" && <RecruitmentCommand realm={realm} command={{ ...command, operation: "VIEW_OFFER" }} label="Mark as reviewed"/>}
    </NativeDisclosure>
    {actionable && <div className={styles.offerDecision}>
      <RecruitmentCommand realm={realm} command={{ ...command, operation: "ACCEPT_OFFER" }} label="Accept offer">
        <Checkbox name="acceptTerms" value="on" isRequired>I agree to this offer and its applicable policies.</Checkbox>
      </RecruitmentCommand>
      <NativeDisclosure title="Decline this offer"><RecruitmentCommand realm={realm} command={{ ...command, operation: "DECLINE_OFFER" }} label="Decline offer">
        <TextAreaField name="reason" isRequired={!!snapshot.declineReasonRequired} maxLength={1000} label={snapshot.declineReasonRequired ? "Reason for declining" : "Reason for declining (optional)"}/>
      </RecruitmentCommand></NativeDisclosure>
    </div>}
    {offer.issuedAt && <footer className={styles.offerDocument}>
      <Anchor className="button button-secondary" href={downloadHref + "?format=pdf"} download><Download size={16} aria-hidden="true"/>Download offer PDF</Anchor>
      {offer.emailAccepted ? <p>Email accepted by the mail provider.</p> : offer.emailPending && active && !expired && <p>
        {offer.needsVerifiedEmail ? "Verify your account email to receive this PDF automatically." : "Automatic email delivery is pending."}
      </p>}
    </footer>}
  </article>;
}
