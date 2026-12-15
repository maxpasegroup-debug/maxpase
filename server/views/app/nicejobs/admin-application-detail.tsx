import { ArrowLeft, ArrowRight, BriefcaseBusiness, ClipboardCheck, Clock3, ListChecks, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Anchor } from "@client/components/ui/navigation";
import { participantInitials } from "@client/lib/participant-language";
import type { applicationService } from "@server/services/nicejobs/applications";
import { adminApplicationAction, type AdminApplicationFacts } from "@server/services/nicejobs/admin-application-action";
import { applicationStatusLabel } from "./applicant-applications";
import list from "@client/app/app/nicejobs/admin-applications.module.css";
import styles from "@client/app/app/nicejobs/admin-application-detail.module.css";

type Detail = Awaited<ReturnType<typeof applicationService.detail>>;
type Props = {
  detail: Detail; back: string; preOffer: AdminApplicationFacts["orientation"];
  profile: ReactNode; appeals: ReactNode; recruitment: ReactNode;
  managementActions: ReactNode[]; showRecruitment: boolean; olderHistory?: string;
};

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function AdminApplicationDetail({ detail, back, preOffer, profile, appeals, recruitment,
  managementActions, showRecruitment, olderHistory }: Props) {
  const management = detail.management;
  const matchedOffer = management?.adminFacts?.match;
  const action = adminApplicationAction(detail, {
    ...management?.adminFacts,
    appealPending: detail.appeals[0]?.action === "APPEAL",
    orientation: preOffer, submissionBlocked: !detail.canEdit
  });
  return <article className={styles.page} aria-labelledby="admin-application-title">
    <div className={styles.toolbar}>
      <Anchor className={styles.back} href={back}><ArrowLeft size={16} aria-hidden="true"/>Back to applications</Anchor>
    </div>

    <header className={styles.header}>
      <div className={styles.identity}>
        <span className={styles.avatar} aria-hidden="true">{participantInitials(detail.candidateName)}</span>
        <div><h1 id="admin-application-title">{detail.candidateName}</h1>
          <p className={styles.role}><BriefcaseBusiness size={16} aria-hidden="true"/>{detail.title}</p></div>
      </div>
      <div className={styles.status}><span className={list.badge} data-state={detail.status}>{applicationStatusLabel(detail.status)}</span>
        {detail.applicationId && <span className={styles.reference}>{detail.applicationId}</span>}</div>
    </header>

    <section className={styles.next} aria-labelledby="application-next-step">
      <ListChecks size={20} aria-hidden="true"/><div><h2 id="application-next-step">{action.owner ? `Next to act · ${action.owner}` : "No action needed"}</h2><p>{action.instruction}</p>
        {matchedOffer && <p className={styles.note}><strong>Automatically matched</strong>
          {matchedOffer.terms && <> · {matchedOffer.terms}</>}
          {Boolean(matchedOffer.minimumCompletedLevels) && <> · {matchedOffer.minimumCompletedLevels} completed {matchedOffer.minimumCompletedLevels === 1 ? "level" : "levels"} required</>}</p>}
        {detail.candidateMessage && <p className={styles.note}><strong>Message to candidate</strong> {detail.candidateMessage}</p>}</div>
    </section>

    <div className={styles.columns}>
      <div className={styles.stack}>
        <section className={styles.panel} aria-labelledby="admin-review-title">
          <h2 id="admin-review-title"><ClipboardCheck aria-hidden="true" size={19}/>Application review</h2>
          <dl className={styles.facts}>
            <div><dt>Eligibility</dt><dd>{applicationStatusLabel(detail.eligibilityStatus)}</dd></div>
            <div><dt>Screening</dt><dd>{applicationStatusLabel(detail.screeningStatus)}</dd></div>
            {preOffer && <><div><dt>Role orientation</dt><dd>{preOffer.passed ? "Passed" : "Pending"}</dd></div>
              <div><dt>Role policies</dt><dd>{preOffer.accepted ? "Acknowledged" : "Pending"}</dd></div></>}
          </dl>
          {managementActions.length > 0 && <div className={styles.controls}>{managementActions}</div>}
          {appeals && <div className={styles.controls}>{appeals}</div>}
        </section>
        <div id="application-recruitment" tabIndex={-1} className={styles.recruitment}>
          <NativeDisclosure title="Interviews and offers" defaultOpen={showRecruitment}>{recruitment}</NativeDisclosure>
        </div>
        {management && <section className={styles.panel} aria-labelledby="decision-history">
          <h2 id="decision-history"><Clock3 size={18} aria-hidden="true"/>Decision history</h2>
          {management.history.length ? <ol className={styles.history}>{management.history.map(entry => <li key={entry.id}>
            <div className={styles.event}><strong>{applicationStatusLabel(entry.action)}</strong>
              <time dateTime={entry.createdAt.toISOString()}>{timestamp.format(entry.createdAt)} UTC</time></div>
            <p>{entry.actor} · {applicationStatusLabel(entry.previousState)} → {applicationStatusLabel(entry.nextState)}</p>
            {entry.internalReason && <p><strong>Management note</strong> {entry.internalReason}</p>}
            {entry.candidateMessage && <p><strong>Candidate message</strong> {entry.candidateMessage}</p>}
            <NativeDisclosure title="Audit details"><p>Audit event {entry.eventId}</p>
              {entry.evidence && <pre>{JSON.stringify(JSON.parse(entry.evidence), null, 2)}</pre>}</NativeDisclosure>
          </li>)}</ol> : <p className={styles.note}>No decisions recorded yet.</p>}
          {olderHistory && <Anchor className={styles.back} href={olderHistory}>Older history <ArrowRight size={15} aria-hidden="true"/></Anchor>}
        </section>}
      </div>

      <div className={styles.stack}>
        <section className={styles.panel} aria-labelledby="record-details">
          <h2 id="record-details"><UserRound size={18} aria-hidden="true"/>Application details</h2>
          <dl className={styles.details}>
            <div><dt>Company</dt><dd>{detail.company}</dd></div>
            <div><dt>Division</dt><dd>{detail.division}</dd></div>
            {management && <div><dt>Job version</dt><dd>{management.version}</dd></div>}
            <div><dt>Submitted</dt><dd>{detail.submittedAt ? <time dateTime={detail.submittedAt.toISOString()}>{date.format(detail.submittedAt)} UTC</time> : "Not submitted"}</dd></div>
          </dl>
          <div className={styles.controls}>{profile}
            {management && <NativeDisclosure title="Application answers">{detail.form.fields.length ? <dl className={styles.answers}>
              {detail.form.fields.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{String(detail.answers[field.key] ?? "Not provided")}</dd></div>)}
            </dl> : <p className={styles.note}>This application has no questions.</p>}</NativeDisclosure>}
            <NativeDisclosure title="Opportunity terms"><OpportunityDisclosure disclosure={detail.disclosure}/></NativeDisclosure>
          </div>
        </section>
      </div>
    </div>
  </article>;
}
