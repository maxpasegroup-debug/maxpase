import { CalendarClock, ClipboardCheck, MessagesSquare, Wallet } from "lucide-react";
import layout from "@client/app/app/nicejobs/enrollments.module.css";
import styles from "@client/app/app/nicejobs/admin-management.module.css";

const checks = [
  { name: "Scheduled workflows", icon: CalendarClock, status: "Manual processing", detail: "Authorized staff run reviewed workflows." },
  { name: "WhatsApp delivery", icon: MessagesSquare, status: "Setup required", detail: "A provider contract and a verified live delivery are required." },
  { name: "Payout delivery", icon: Wallet, status: "Setup required", detail: "A payout request records the intended transfer. Confirm payment using transfer evidence." },
  { name: "Participant pilot", icon: ClipboardCheck, status: "Awaiting verification", detail: "A manager and a participant must sign off on the pilot." },
];

export function AdminSystemReadiness() {
  return <section className={layout.page} aria-labelledby="readiness-title">
    <header className={layout.heading}><h1 id="readiness-title">System and launch readiness</h1></header>
    <section className={layout.panel} aria-labelledby="launch-checks">
      <h2 id="launch-checks">Launch checks</h2>
      <ul className={styles.readinessList}>
        {checks.map(({ name, icon: Icon, status, detail }) => <li key={name}>
          <span className={styles.emptyIcon}><Icon size={19} aria-hidden="true"/></span>
          <div><h3>{name}</h3><p>{detail}</p></div>
          <span className={styles.readinessStatus}>{status}</span>
        </li>)}
      </ul>
    </section>
    <section className={layout.panel} aria-labelledby="required-approvals"><h2 id="required-approvals">Required approvals</h2>
      <dl className={styles.approvalList}>
        <div><dt>Job offers</dt><dd>Jobs set for individual review require management approval. Automatic offers use the published matching requirements. The participant accepts the issued offer.</dd></div>
        <div><dt>Activation reviews</dt><dd>An authorized reviewer checks the readiness evidence before approving activation.</dd></div>
        <div><dt>Earnings and settlements</dt><dd>Compensation rules, incentive decisions and settlements each retain their independent approval steps.</dd></div>
        <div><dt>External messages</dt><dd>Verify the provider, participant consent and approved policy. An independent reviewer approves the message before staff confirm dispatch.</dd></div>
      </dl>
    </section>
  </section>;
}
