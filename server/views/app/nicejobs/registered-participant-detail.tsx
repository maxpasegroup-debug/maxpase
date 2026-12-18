import { BadgeCheck, BriefcaseBusiness, CalendarDays, ContactRound, FileCheck2, GraduationCap, IdCard, KeyRound } from "lucide-react";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { Link } from "@client/components/ui/navigation";
import { accountStatusLabels } from "@client/lib/nicejobs-account-status";
import { participantInitials } from "@client/lib/participant-language";
import type { participantManagement } from "@server/services/nicejobs/participant-management";
import { AccountLifecyclePanel } from "./account-lifecycle-panel";
import styles from "@client/app/app/nicejobs/registered-participant-detail.module.css";

type Detail = Awaited<ReturnType<typeof participantManagement.detail>>;
const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

function RecordDate({ value }: { value: string | Date }) {
  const date = new Date(value);
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)} UTC</time>;
}

function Verification({ date }: { date: Date | null }) {
  return date
    ? <span className={styles.verification} data-tone="positive"><BadgeCheck size={14} aria-hidden="true"/>Verified <RecordDate value={date}/></span>
    : <span className={styles.verification} data-tone="pending">Unverified</span>;
}

const readable = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase().replaceAll("_", " ");

export function RegisteredParticipantDetail({ data, realm, href, backHref, incompleteDirectory, historyHref, adminViews }: {
  data: Detail; realm: string; href: (view: string, params: Record<string, string>) => string;
  backHref: string; incompleteDirectory: boolean; historyHref: (after: string) => string; adminViews?: string[];
}) {
  const { participant, account, consent, enrollments, assignments } = data;
  return <article className={styles.page} aria-labelledby="participant-name">
    <Link className={styles.back} href={backHref}><span aria-hidden="true">←</span>
      {incompleteDirectory ? "Back to incomplete profiles" : "Back to registered participants"}
    </Link>
    <header className={styles.identity}>
      <span className={styles.avatar} aria-hidden="true">{participantInitials(participant.name)}</span>
      <h1 id="participant-name">{participant.name}</h1>
      <div className={styles.meta}>
        <span><IdCard size={16} aria-hidden="true"/><span>{participant.niceJobsId ? <><span className="sr-only">Participant ID </span>{participant.niceJobsId}</> : "Participant ID pending"}</span></span>
        <span><CalendarDays size={16} aria-hidden="true"/><span>Registered <RecordDate value={participant.registeredAt}/></span></span>
      </div>
      {account && <span className={styles.status} data-status={account.status}><span className="sr-only">Account status: </span>{accountStatusLabels[account.status]}</span>}
    </header>

    <div className={styles.columns}>
      {(account || enrollments || assignments) && <div className={styles.column}>
        {account && <section className={styles.card}>
          <h2><ContactRound aria-hidden="true"/>Contact details</h2>
          {account.status === "ARCHIVED" ? <p>Account closed</p> : <dl className={styles.contacts}>
            <div><dt>Email</dt><dd><span>{account.email}</span><Verification date={account.emailVerifiedAt}/></dd></div>
            <div><dt>Mobile</dt><dd><span>{account.jobsPhone ?? "Not recorded"}</span>{account.jobsPhone && <Verification date={account.jobsPhoneVerifiedAt}/>}</dd></div>
          </dl>}
          {account.status === "ACTIVE" && <Link className={styles.recovery} href="/sites/jobs/reset-password"><KeyRound size={15} aria-hidden="true"/>Participant PIN recovery</Link>}
        </section>}

        {enrollments && <section className={styles.card}>
          <h2><GraduationCap aria-hidden="true"/>Onboarding</h2>
          <dl className={styles.facts}>
            <div><dt>Profile setup</dt><dd>{data.profileComplete ? "Complete" : "Incomplete"}</dd></div>
            {data.aboutYou && <div><dt>Current situation</dt><dd>{readable(data.aboutYou)}</dd></div>}
          </dl>
          {enrollments.length ? <ul className={styles.records}>{enrollments.map(row => <li key={row.reference}>
            {realm === "jobs" ? <strong>{row.application.area.version.title}</strong> :
              <Link href={href("onboarding", { reference: row.reference })}>{row.application.area.version.title}</Link>}
            <span>{readable(row.status)} · Readiness {readable(row.readinessStatus)}</span>
          </li>)}</ul> : <p className={styles.note}>No opportunity onboarding has started.</p>}
          {realm !== "jobs" && data.moreEnrollments && <AdminNavLink href={href("onboarding", { search: participant.name })}>View more onboarding records</AdminNavLink>}
        </section>}

        {assignments && <section className={styles.card}>
          <h2><BriefcaseBusiness aria-hidden="true"/>Opportunity assignments</h2>
          {assignments.length ? <ul className={styles.records}>{assignments.map(row => <li key={row.id}>
            <Link href={href("worker-detail", { assignmentId: row.id })}>{row.version.title}</Link><span>{readable(row.status)}</span>
            {realm === "jobs" && row.status === "ACTIVE" && <div className={styles.assignmentLinks}>
              {adminViews?.includes("active-workforce") && <Link href={href("worker-detail", { assignmentId: row.id }) + "#goals"}>30-day goals</Link>}
              {adminViews?.includes("monthly-activity-plans") && <Link href={href("monthly-activity-plans", { assignmentId: row.id })}>Monthly activity plan</Link>}
            </div>}
          </li>)}</ul> : <p>No assignments recorded.</p>}
          {data.moreAssignments && <AdminNavLink href={href("active-workforce", { search: participant.name })}>View workforce directory</AdminNavLink>}
        </section>}
      </div>}

      <div className={styles.column}>
        <section className={styles.card}>
          <h2><FileCheck2 aria-hidden="true"/>Registration consent</h2>
          <dl className={styles.facts}>
            <div><dt>Registration notice</dt><dd>{consent.noticeVersion ? "Version " + consent.noticeVersion : "No acknowledgement recorded"}</dd></div>
            <div><dt>Terms and privacy</dt><dd>{consent.acceptance ? <>Accepted <RecordDate value={consent.acceptance.acceptedAt}/></> : "No acceptance recorded"}</dd></div>
          </dl>
          {consent.acceptance && <details className={styles.versions}><summary>Policy versions</summary>
            <dl className={styles.facts}>
              <div><dt>Terms</dt><dd>{consent.acceptance.termsVersion}</dd></div>
              <div><dt>Privacy</dt><dd>{consent.acceptance.privacyVersion}</dd></div>
            </dl>
          </details>}
        </section>
        {realm === "jobs" && account && data.history && <div className={`${styles.card} ${styles.access}`}>
          <AccountLifecyclePanel directory="participant" targetId={participant.id} account={account}
            canManage={data.canManageAccount} history={data.history} historyHref={historyHref}/>
        </div>}
      </div>
    </div>
  </article>;
}
