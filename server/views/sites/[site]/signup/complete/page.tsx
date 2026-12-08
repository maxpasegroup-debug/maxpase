import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Check, RefreshCw } from "lucide-react";
import { HiddenField } from "@client/components/ui/hidden-field";
import { notFound, redirect } from "next/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Link, Anchor } from "@client/components/ui/navigation";
import { NativeCheckbox } from "@client/components/ui/form-fields";
import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { RegistrationAction } from "@client/app/app/nicejobs/registration-action";
import styles from "@client/app/app/nicejobs/registration.module.css";
import { requestPortal } from "@server/services/portals/request";
import { getRegistrationIdentity } from "@server/services/portals/session";
import { registrationPath, registrationStep, registrationService } from "@server/services/nicejobs/registration";

export const metadata = { title: "Registration progress | NICEJOBS", robots: { index: false, follow: false } };
const descriptions = ["", "", "", "Read each document and select Accept if you agree to that version.",
  "Select each remaining checkbox to record your acceptance.", "Check your application decision and reviewer remarks.",
  "Your application is approved. Your confirmation email contains the link to your dashboard.", "Your application is approved and your confirmation email has been sent."];

export default async function RegistrationComplete({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = (await getRegistrationIdentity(site))?.session;
  if (!session) redirect(paths.login);
  const row = await registrationService.read(session.userId);
  const step = registrationStep(row);
  if (!row || step < 3) redirect(registrationPath(step, paths));
  const allAccepted = row.documents.length === 2 && row.documents.every(doc => doc.acceptedAt);
  const accepted = <span className={styles.accepted} data-complete="true"><Check size={16} aria-hidden="true"/>Accepted</span>;
  const documents = row.documents.map(doc => <NativeDisclosure key={doc.key} className={styles.document}
    title={<span className={styles.documentTitle}>{doc.title}{doc.acceptedAt ? accepted : doc.reviewedAt ? " · Reviewed" : ""}</span>}>
    <small>Version {doc.version}</small>{doc.body.split("\n\n").map(p => <p key={p}>{p}</p>)}
    {doc.acceptedAt ? accepted : step === 3 && <RegistrationAction action="accept-document" revision={row.revision}
      fields={{ key: doc.key, version: doc.version }} label="Accept"/>}
  </NativeDisclosure>);
  return <RegistrationWorkflow current={step} paths={paths} signedIn completedContent={{
    2: row.submittedAt && `Submitted on ${row.submittedAt.toLocaleDateString("en-GB", { timeZone: "UTC" })}`,
    3: step > 4 && <NativeDisclosure title="Read the reviewed documents">{documents}</NativeDisclosure>,
    4: allAccepted && "Both document versions accepted.",
    6: row.emailSentAt && `Confirmation sent to ${row.emailRecipient}.`
  }}>
    <p>{step === 4 && allAccepted ? "You have accepted both documents. Continue to the eligibility check." : descriptions[step]}</p>
    <section className={styles.panel}>
      {(step === 3 || step === 4) && documents}
      {step === 4 && <RegistrationAction action="accept" revision={row.revision} label={allAccepted ? "Continue" : "Accept and continue"}>
        {row.documents.map(doc => doc.acceptedAt ? <HiddenField key={doc.key} name={doc.key} value={doc.version}/> : <label className={styles.choice} key={doc.key}>
          <NativeCheckbox required name={doc.key} value={doc.version}/> I accept the {doc.title} (version {doc.version}).
        </label>)}
      </RegistrationAction>}
      {step === 5 && <><Feedback tone={row.status === "REJECTED" ? "danger" : undefined}>
        {row.status === "PENDING" ? "Pending · Your application is in the review queue." : row.status === "UNDER_REVIEW" ? "Under review · An administrator is reviewing your application." : "Rejected · Your application was declined."}
      </Feedback>{row.remarks && <p>{row.remarks}</p>}</>}
      {step === 6 && <Feedback>{row.emailStatus === "NEEDS_RECONCILIATION" ? "Your confirmation delivery needs review. Please contact NICEJOBS support." : `We’ll automatically send your confirmation to ${row.emailRecipient}.`}</Feedback>}
      {step === 6 && <Anchor href={paths.signup + "/complete"} className={styles.refreshAction}>
        <RefreshCw size={16} aria-hidden="true"/>Refresh status
      </Anchor>}
      {step === 5 && <Anchor href={paths.signup + "/complete"}>Refresh status</Anchor>}
      {step === 7 && <Link className="portal-button" href={paths.gateway}>Enter NICEJOBS dashboard</Link>}
    </section>
  </RegistrationWorkflow>;
}
