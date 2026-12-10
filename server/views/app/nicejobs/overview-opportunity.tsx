import { ArrowRight, BriefcaseBusiness, Check, FilePenLine } from "lucide-react";
import type { ReactNode } from "react";
import { Checkbox } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { Disclosure } from "@client/components/ui/disclosure";
import { Image } from "@client/components/ui/media";
import { Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { RecruitmentCommand } from "@client/app/app/nicejobs/recruitment-command";
import { OverviewPractice } from "@client/app/app/nicejobs/overview-opportunity-practice";
import layout from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/overview-opportunity.module.css";
import { applicationService } from "@server/services/nicejobs/applications";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { trainingJobsHref } from "@server/services/nicejobs/in-house-opportunity";
import { referralService } from "@server/services/nicejobs/referrals";
import { recruitmentService } from "@server/services/nicejobs/recruitment";
import { mentorControl } from "@server/services/nicejobs/mentor-control";
import { practiceGuides, practiceSelection, readPracticeEnrollments } from "@server/services/nicejobs/participant-practice";
import { OverviewTraining } from "./overview-opportunity-training";
import type { OverviewPageProps } from "./overview-types";

const titleForStatus = (value: string) => value.replaceAll("_", " ").toLowerCase();

export function OpportunityCard({ brand, airaWordmark, badge, title, description, children }: {
  brand: string; airaWordmark: boolean; badge?: ReactNode; title: string; description: string; children: ReactNode;
}) {
  return <article className={styles.opportunity}>
    <div className={styles.opportunityCopy}>
      <div className={styles.brand}>{airaWordmark
        ? <span className={styles.wordmark} aria-hidden="true"><b>AIRA</b><small>Startup Skool</small></span>
        : <BriefcaseBusiness size={20}/>}
        {brand}</div>
      {badge}<h2>{title}</h2><p>{description}</p>{children}
    </div>
    <div className={styles.opportunityPhoto}><Image src="/images/nicejobs-guided-practice.webp" alt="An advisor guiding learners through a program" fill sizes="(max-width: 700px) 90vw, 34vw" /></div>
  </article>;
}

export function AssignmentCard({ children }: { children: ReactNode }) {
  return <article className={styles.agreement}>
    <span className={styles.agreementIcon}><FilePenLine size={36}/></span>{children}
  </article>;
}

async function OpportunityDetails({ base, query, userId }: OverviewPageProps) {
  const versionId = typeof query.versionId === "string" ? query.versionId : undefined;
  const available = await dashboardRead(() => applicationService.opportunities(userId, versionId ? { versionId, limit: 1 } : { limit: 20 }));
  const records = available.data?.records ?? [];
  const job = records.find(record => record.code === "JOB-001") ?? records[0];
  const disclosure = job?.disclosure;
  if (!job) return <section className={layout.page}><h1 className={layout.heading}>Opportunity Details</h1>
    <Feedback>{available.status === "UNAVAILABLE" ? "Published opportunities could not be loaded." : versionId ? "This opportunity is unavailable to your account." : "There are no open opportunities to display."}</Feedback>
    <Link href={base + "?view=opportunities"}>Back to opportunities</Link></section>;
  const [own, eligibility, active] = await Promise.all([
    dashboardRead(() => applicationService.list(userId, true, {versionId:job.id,recent:true,limit:1})),
    disclosure?.journey?.prerequisite ? dashboardRead(() => applicationService.levelEligibility(userId,job.id)) : null,
    dashboardRead(() => referralService.assignments(userId))
  ]);
  const application = own.data?.records[0];
  const hasOffer = application && ["OFFER","OFFER_ACCEPTED"].includes(application.status);
  const assignment = active.data?.find(a => a.versionId === job.id);
  const route = (view:string, fields:Record<string,string>={}) => base + "?" + new URLSearchParams({view,...fields});
  const terms = disclosure?.journey?.prerequisite;
  const next = assignment ? trainingJobsHref(base, assignment.id, job.code) : hasOffer ? route("opportunity-agreement",{reference:application.reference}) : application ? route("my-applications",{reference:application.reference}) :
    own.status==="AVAILABLE" && (!terms || eligibility?.data?.eligible) ? route("apply",{versionId:job.id}) : null;
  return <section className={layout.page}>
    <header><Link href={route("opportunities")}>Back to opportunities</Link><h1 className={layout.heading}>Opportunity Details</h1></header>
    <OpportunityCard brand={disclosure?.brand ?? job.company} airaWordmark={job.code === "JOB-001"} title={job.title} description={job.description ?? ""}>
      <div className={styles.facts}><section><h3>Incentive</h3><p>{disclosure?.incentives ?? "See the published terms."}</p></section>
      <section><h3>Eligibility</h3><p>{disclosure?.eligibility ?? "See the published terms."}</p>
        {terms && <p>{terms.requireReadiness && (eligibility?.data?.ready ? "Prior training completed. " : "Complete the prior level’s practical jobs or obtain readiness approval. ")}
          {terms.verifiedAdmissions > 0 && (eligibility?.data ? eligibility.data.verified + " of " : "") + terms.verifiedAdmissions + " verified admissions required."}</p>}</section></div>
      {next ? <LinkButton href={next} className={styles.primary} color="primary" endContent={<ArrowRight size={16}/>}>{assignment ? "Open training jobs" : hasOffer ? "Review agreement" : application ? "View my application" : "Start application"}</LinkButton> :
        <Feedback>{own.status !== "AVAILABLE" || eligibility?.status === "UNAVAILABLE" ? "Your eligibility or application status could not be checked." : "Complete the published prerequisites to apply."} <Link href={route("journey-map")}>View journey</Link></Feedback>}
    </OpportunityCard>
    <nav className={styles.choices} aria-label="Opportunity actions">
      {assignment && hasOffer && <Link href={route("opportunity-agreement",{reference:application.reference})}>Review agreement</Link>}
      {!assignment && hasOffer && application.status==="OFFER_ACCEPTED" && <Link href={route("job-space",{reference:application.reference,tab:"training"})}>Open assigned training</Link>}
      <Link href={route("share-resources",assignment ? {assignmentId:assignment.id} : {})}>Share resources</Link>
      <Link href={route("missions")}>Open my missions</Link>
      {assignment && <Link href={route("admission-tracker",{opportunity:assignment.id})}>Open admission tracker</Link>}
    </nav><Disclosure title="Full published terms"><OpportunityDisclosure disclosure={disclosure ?? null}/></Disclosure>
    <div className={styles.choices}>{records.filter(other => other.id !== job.id).map(other => <Link key={other.id} href={route("opportunity-details",{versionId:other.id})}>{other.title}<ArrowRight size={15}/></Link>)}</div>
  </section>;
}

async function Agreement({ base, query, realm, userId }: OverviewPageProps) {
  const requested = typeof query.reference === "string" ? query.reference : undefined;
  const [issued, accepted] = await Promise.all(["OFFER", "OFFER_ACCEPTED"].map(status =>
    dashboardRead(() => applicationService.list(userId, true, { status, recent: true, limit: 10 }))));
  const records = [...(issued.data?.records ?? []), ...(accepted.data?.records ?? [])];
  const reference = requested ?? records[0]?.reference;
  const result = reference ? await dashboardRead(() => recruitmentService.detail(userId, reference, true)) : null;
  const recruitment = result?.data;
  const offer = recruitment?.offers.find(item => item.active) ?? recruitment?.offers[0];
  const canAccept = recruitment?.status === "OFFER" && offer?.active && !offer.expired && ["ISSUED", "VIEWED"].includes(offer.status);
  const snapshot = offer?.snapshot;
  const fields = [["Role & Responsibilities", snapshot?.expectations], ["Incentive Policy", snapshot?.incentives], ["Work Guidelines & Ethics", snapshot?.terms]];
  const policies = snapshot?.preOffer?.policies as { key: string; title: string; text: string; version: string }[] | undefined;
  return <section className={layout.page}>
    <header><h1 className={layout.heading}>Opportunity Agreement</h1></header>
    {(issued.status === "UNAVAILABLE" || accepted.status === "UNAVAILABLE" || result && !result.data) && <Feedback>Agreement records could not be opened. <Link href={base + "?view=my-applications"}>Check your applications</Link></Feedback>}
    {offer && recruitment && reference ? <AssignmentCard>
      <h2>{String(snapshot.jobTitle ?? snapshot.title)} Assignment</h2><p>{String(snapshot.company ?? "")}</p>
      <span className={styles.preview}>Version {offer.number} · {offer.expired ? "Expired" : titleForStatus(offer.status)}</span>
      <p>{canAccept ? "Please read and accept the assignment terms for this opportunity." : "Review this version of your assignment terms."}</p>
      <div className={styles.termList}>{fields.filter(([, value]) => typeof value === "string" && value.trim()).map(([name, value]) =>
        <Disclosure key={name} title={<span><Check size={16}/>{name}</span>}><p>{value}</p></Disclosure>)}
        {policies?.map(policy => <Disclosure key={policy.key} title={<span><Check size={16}/>{policy.title}</span>}><p>{policy.version}</p><p>{policy.text}</p></Disclosure>)}
      </div>
      <Link href={(realm === "jobs" ? base.startsWith("/sites/jobs") ? "/sites/jobs" : "" : "/app/nicejobs") + "/offers/" + encodeURIComponent(offer.reference)} download>Download the full agreement</Link>
      {canAccept && <RecruitmentCommand realm={realm} label="Accept & Continue" command={{ operation: "ACCEPT_OFFER", reference, revision: recruitment.revision, offerReference: offer.reference, recordRevision: offer.revision }}>
        <Checkbox name="acceptTerms" value="on" isRequired>I have read and agree to the Opportunity Terms.</Checkbox>
      </RecruitmentCommand>}
      {offer.active && offer.status === "ACCEPTED" && realm === "jobs" && <LinkButton color="primary" href={(base.startsWith("/sites/jobs") ? "/sites/jobs" : "") + "/signup/next-stage"}>
        Continue to my earning plan <ArrowRight size={16}/>
      </LinkButton>}
      <Link href={base + "?view=my-applications&reference=" + encodeURIComponent(reference)}>View application and offer history <ArrowRight size={15}/></Link>
    </AssignmentCard> : <AssignmentCard><h2>No issued agreement available</h2><p>Your offer appears here after it has been issued to your account.</p><Link href={base+"?view=my-applications"}>My applications and offers</Link></AssignmentCard>}
    {records.some(row => row.reference !== reference) && <div className={styles.choices}>{records.filter(row => row.reference !== reference).map(row =>
      <Link key={row.reference} href={base + "?view=opportunity-agreement&reference=" + encodeURIComponent(row.reference)}>{row.title} · {titleForStatus(row.status)} <ArrowRight size={15}/></Link>)}</div>}
    {(issued.data?.nextCursor || accepted.data?.nextCursor) && <Link href={base + "?view=my-applications"}>All applications and offers</Link>}
  </section>;
}

async function ParticipantPractice({ base, userId, query, context, realm }: OverviewPageProps) {
  const topic = typeof query.topic === "string" ? query.topic : undefined;
  const reference = typeof query.reference === "string" ? query.reference : undefined;
  const access = await readPracticeEnrollments(userId, context.navigation.data?.training.own, reference);
  const { selected, options } = practiceSelection(access.enrollments, topic, reference);
  const guide = realm === "jobs" ? (await mentorControl.read(userId, selected, false)).current.guide : { ...practiceGuides[selected], enabled: true };
  const route = (view: string, fields: Record<string, string> = {}) => base + "?" + new URLSearchParams({ view, ...fields });
  return <section className={layout.page}>
    <header><h1 className={layout.heading}>Conversation practice</h1><p>{guide.title}</p></header>
    {options.length > 0 && <nav className={styles.choices} aria-label="Practice topic">
      {(["communication", ...options] as const).map(key =>
        <Link key={key} href={route("practice-room", {topic:key})} aria-current={selected === key ? "page" : undefined}>{key === selected ? guide.title : practiceGuides[key].title}</Link>)}
    </nav>}
    {access.unavailable || context.navigation.status === "UNAVAILABLE"
      ? <Feedback>Your assigned practice topics could not all be checked. <Link href={route("practice-room")}>Try again</Link></Feedback>
      : (reference || topic && topic !== "communication") && selected === "communication"
        ? <Feedback>This opportunity practice is unavailable for your learning path. You can rehearse a general learner conversation.</Feedback> : null}
    {guide.enabled ? <OverviewPractice key={selected} conversation={guide.turns} introduction={guide.introduction}/> : <Feedback>Practice for this topic is paused. Your training resources are available below.</Feedback>}
    <div className={styles.choices}><Link href={route("training-resources", {topic:selected})}>Open practice guide</Link></div>
  </section>;
}

export function OverviewOpportunity(props: OverviewPageProps) {
  switch (props.view) {
    case "practice-room":
      return <ParticipantPractice {...props}/>;
    case "training-resources": return <OverviewTraining {...props}/>;
    case "opportunity-details": return <OpportunityDetails {...props}/>;
    case "opportunity-agreement": return <Agreement {...props}/>;
    default: return null;
  }
}
