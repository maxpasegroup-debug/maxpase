import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Check, RefreshCw } from "lucide-react";
import { HiddenField } from "@client/components/ui/hidden-field";
import { notFound, redirect } from "next/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Anchor } from "@client/components/ui/navigation";
import { NativeCheckbox } from "@client/components/ui/form-fields";
import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { RegistrationCountdown } from "@client/app/app/nicejobs/registration-countdown";
import { approvalDueAt } from "@server/services/nicejobs/registration-approval";
import { RegistrationAction } from "@client/app/app/nicejobs/registration-action";
import styles from "@client/app/app/nicejobs/registration.module.css";
import { requestPortal } from "@server/services/portals/request";
import { getRegistrationIdentity } from "@server/services/portals/session";
import { registrationPath, registrationStep, registrationService } from "@server/services/nicejobs/registration";

export const metadata = { title: "Registration progress | NICEJOBS", robots: { index: false, follow: false } };
const decisions: Partial<Record<string, readonly [string, string]>> = {
  PENDING: ["Pending", "Your registration is in the review queue."],
  UNDER_REVIEW: ["Under review", "An administrator is reviewing your registration."],
  REJECTED: ["Rejected", "Your registration was declined."]
} as const;

export default async function RegistrationComplete({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = (await getRegistrationIdentity(site))?.session;
  if (!session) redirect(paths.login);
  const row = await registrationService.read(session.userId);
  const step = registrationStep(row);
  if (!row || step < 3) redirect(registrationPath(step, paths));
  const allAccepted = row.documents.length === 2 && row.documents.every(doc => doc.acceptedAt);
  const refresh = <Anchor href={paths.signup + "/complete"} className={styles.refreshAction}>
    <RefreshCw size={16} aria-hidden="true"/>Refresh status
  </Anchor>;
  const documents = row.documents.map(doc => <NativeDisclosure key={doc.key} className={styles.document}
    title={<span className={styles.documentTitle}>
      <span>{doc.title}<small>Version {doc.version}</small></span>
      <span className={styles.policyStatus} data-accepted={Boolean(doc.acceptedAt)}>
        {doc.acceptedAt && <Check size={16} aria-hidden="true"/>}
        {doc.acceptedAt ? "Accepted" : doc.reviewedAt ? "Reviewed" : "To review"}
      </span>
    </span>}>
    {doc.body.split("\n\n").map((paragraph, i) => <p key={i}>{paragraph}</p>)}
    {!doc.acceptedAt && step === 3 && <RegistrationAction action="accept-document" revision={row.revision}
      fields={{ key: doc.key, version: doc.version }} label={"Accept " + doc.title}/>}
  </NativeDisclosure>);
  const deadline = approvalDueAt(row);
  const decision = decisions[row.status] ?? ["Status unavailable", "Refresh to check the latest decision."];
  return <RegistrationWorkflow current={step} paths={paths} signedIn dashboardHref={row.status === "APPROVED" ? paths.gateway : undefined} completedContent={{
    2: row.submittedAt && `Submitted on ${row.submittedAt.toLocaleDateString("en-GB", { timeZone: "UTC" })}`,
    3: step > 4 && documents.length > 0 && <NativeDisclosure title="Read the reviewed documents">{documents}</NativeDisclosure>,
    4: allAccepted && "Both document versions accepted.",
    6: row.emailSentAt && (row.emailRecipient ? `Confirmation sent to ${row.emailRecipient}.` : "Confirmation email sent.")
  }}>
    {(step === 3 || step === 4) && <section className={styles.participantPanel} aria-label="Policy documents">
      <p>{step === 3 ? "Open each document, read the current version and select Accept if you agree." :
        allAccepted ? "You have accepted both documents. Continue to start the two-minute approval timer." :
          "Read the documents and confirm any versions you still need to accept."}</p>
      {documents.length > 0 && <div className={styles.documents}>{documents}</div>}
      {row.documents.length !== 2 && <><Feedback tone="warning">Both policy documents are required to continue. Refresh to check for the current versions.</Feedback>{refresh}</>}
      {step === 4 && row.documents.length === 2 && <RegistrationAction action="accept" revision={row.revision} label={allAccepted ? "Continue" : "Accept and continue"}>
        {row.documents.map(doc => doc.acceptedAt ? <HiddenField key={doc.key} name={doc.key} value={doc.version}/> : <label className={styles.choice} key={doc.key}>
          <NativeCheckbox required name={doc.key} value={doc.version}/>
          <span>I accept the {doc.title} (version {doc.version}).</span>
        </label>)}
      </RegistrationAction>}
    </section>}
    {deadline && <RegistrationCountdown dueAt={deadline.getTime()} serverTime={Date.now()}/>}
    {step === 5 && !deadline && <section className={styles.participantPanel} aria-label="Registration decision">
      <div className={styles.decision}><strong className={styles.decisionLabel} data-status={row.status}>{decision[0]}</strong><p>{decision[1]}</p></div>
      {row.remarks && <div className={styles.remarks}><h3>Reviewer remarks</h3><p>{row.remarks}</p></div>}
      {refresh}
    </section>}
    {step === 6 && <section className={styles.participantPanel} aria-label="Confirmation status">
      <p>Your registration is approved. You can open your dashboard below.</p>
      {row.emailStatus === "NEEDS_RECONCILIATION" ? <Feedback tone="warning">Your confirmation delivery needs review. Please contact NICEJOBS support.</Feedback> :
        <Feedback>{row.emailRecipient ? `We’ll automatically send your confirmation to ${row.emailRecipient}.` : "Your confirmation email is pending."}</Feedback>}
      {refresh}
    </section>}
    {step === 7 && <p>Your registration is approved and your confirmation email has been sent.</p>}
  </RegistrationWorkflow>;
}
