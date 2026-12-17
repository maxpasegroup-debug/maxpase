import { earningPlanSetupHref } from "@server/services/nicejobs/journey-profile";
import { hasAvailableRole } from "@client/lib/job-level-requirement";
import { PostingAccessList } from "@client/app/app/nicejobs/posting-access-list";
import { PlanningHeading } from "./planning-summary";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Download, FilePenLine } from "lucide-react";
import type { ReactNode } from "react";
import { Checkbox } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { Disclosure } from "@client/components/ui/disclosure";
import { formatUserTime } from "@client/lib/timezone";
import { browseContext, opportunityHref } from "./opportunity-browse";
import theme from "@client/app/app/nicejobs/training-detail.module.css";
import { Anchor, Link } from "@client/components/ui/navigation";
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
  return <header className={theme.hero}>
    <div className={styles.brand}>{airaWordmark ? <span className={styles.wordmark} aria-hidden="true"><b>AIRA</b><small>Startup Skool</small></span> : <BriefcaseBusiness size={18} aria-hidden="true"/>}{brand}</div>
    {badge}<h1 className={layout.heading}>{title}</h1>{description && <p>{description}</p>}{children}
  </header>;
}

export function AgreementHeader({ title, company, status, children }: { title: string; company?: string; status: string; children?: ReactNode }) {
  return <header className={theme.hero}>
    <div className={theme.meta}><FilePenLine size={17} aria-hidden="true"/>Opportunity agreement <span className={styles.status} data-status={status.toLowerCase()}>{status}</span></div>
    <h1 className={layout.heading}>{title}</h1>{company && <p>{company}</p>}{children}
  </header>;
}

export function OpportunityBack({ href, children }: { href: string; children: ReactNode }) {
  return <Link className={styles.back} href={href}><ArrowLeft size={16} aria-hidden="true"/>{children}</Link>;
}

async function OpportunityDetails({ base, query, userId }: OverviewPageProps) {
  const versionId = typeof query.versionId === "string" ? query.versionId : undefined;
  const context = browseContext(query);
  const back = <OpportunityBack href={opportunityHref(base, "opportunities", context)}>Back to opportunities</OpportunityBack>;
  const retry = <Anchor href={opportunityHref(base, "opportunity-details", { ...context, ...(versionId ? {versionId} : {}) })}>Retry opportunity</Anchor>;
  const available = await dashboardRead(() => applicationService.opportunities(userId, versionId ? { versionId, limit: 1 } : { limit: 20 }));
  const records = available.data?.records ?? [];
  const job = records.find(record => record.code === "JOB-001") ?? records[0];
  const disclosure = job?.disclosure;
  if (!job) return <section className={layout.page + " " + theme.page}>{back}<h1 className={layout.heading}>Opportunity details</h1>
    <Feedback>{available.status === "UNAVAILABLE" ? <>Published opportunities could not be loaded. {retry}</> : available.status === "UNAUTHORIZED" || versionId ? "This opportunity is unavailable to your account." : "There are no open opportunities to display."}</Feedback></section>;
  const [own, eligibility, active] = await Promise.all([
    dashboardRead(() => applicationService.list(userId, true, {versionId:job.id,recent:true,limit:1})),
    disclosure?.journey?.prerequisite ? dashboardRead(() => applicationService.levelEligibility(userId,job.id)) : null,
    dashboardRead(() => referralService.assignments(userId))
  ]);
  const application = own.data?.records[0];
  const hasOffer = application && ["OFFER","OFFER_ACCEPTED"].includes(application.status);
  const assignment = active.data?.find(a => a.versionId === job.id);
  const roleStatus = assignment ? "Active assignment" : application && titleForStatus(application.status);
  const route = (view: string, fields: Record<string, string> = {}) => opportunityHref(base, view, fields);
  const terms = disclosure?.journey?.prerequisite;
  const next = assignment ? trainingJobsHref(base, assignment.id, job.code) : hasOffer ? route("opportunity-agreement",{reference:application.reference, versionId:job.id, ...context}) : application ? route("my-applications",{reference:application.reference}) :
    own.status==="AVAILABLE" && hasAvailableRole(job.roles) && (!terms || eligibility?.data?.eligible) ? route("apply",{versionId:job.id}) : null;
  return <section className={layout.page + " " + theme.page}>{back}
    <OpportunityCard brand={disclosure?.posting?.companyName || disclosure?.brand || job.company} airaWordmark={job.code === "JOB-001"} title={job.title} description={job.description ?? ""}
      badge={roleStatus && <span className={styles.status}>{roleStatus}</span>}>
      {next ? <LinkButton href={next} className={layout.button} color="primary" endContent={<ArrowRight size={16} aria-hidden="true"/>}>{assignment ? "Open training jobs" : hasOffer ? "Review agreement" : application ? "View my application" : "Start application"}</LinkButton> :
        <Feedback>{own.status !== "AVAILABLE" || eligibility && eligibility.status !== "AVAILABLE" ? <>Your eligibility or application status could not be checked. {retry}</> : "Complete the published prerequisites to apply."} <Link href={route("journey-map")}>View journey</Link></Feedback>}
    </OpportunityCard>
    <div className={styles.facts}><section><h2>Eligibility</h2><p>{disclosure?.eligibility ?? "See the published terms."}</p>
      <PostingAccessList roles={job.roles}/>
      {terms && <p>{terms.requireReadiness && (eligibility?.data?.ready ? "Prior training completed. " : eligibility?.data ? "Complete the prior level’s practical jobs or obtain readiness approval. " : "Prior training status unavailable. ")}
        {terms.verifiedAdmissions > 0 && (eligibility?.data ? eligibility.data.verified + " of " : "") + terms.verifiedAdmissions + " verified admissions required."}</p>}</section>
      <section><h2>Incentives</h2><p>{disclosure?.incentives ?? "See the published terms."}</p></section></div>
    <Disclosure title="Full published terms"><OpportunityDisclosure roles={job.roles} disclosure={disclosure ?? null}/></Disclosure>
    <nav className={styles.choices} aria-label="Opportunity actions">
      {assignment && hasOffer && <Link href={route("opportunity-agreement",{reference:application.reference, versionId:job.id, ...context})}>Review agreement</Link>}
      {!assignment && hasOffer && application.status==="OFFER_ACCEPTED" && <Link href={route("job-space",{reference:application.reference,tab:"training"})}>Open assigned training</Link>}
      {application && job.roles && job.roles.length > 1 && hasAvailableRole(job.roles) && <Link href={route("apply", { versionId: job.id })}>Browse jobs in this posting</Link>}
      <Link href={route("share-resources",assignment ? {assignmentId:assignment.id} : {})}>Share resources</Link>
      <Link href={route("missions")}>Open my missions</Link>
      {assignment && <Link href={route("admission-tracker",{opportunity:assignment.id})}>Open admission tracker</Link>}
    </nav>
    <div className={styles.choices}>{records.filter(other => other.id !== job.id).map(other => <Link key={other.id} href={route("opportunity-details",{versionId:other.id, ...context})}>{other.title}<ArrowRight size={15}/></Link>)}</div>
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
  const fields = [
    ["Role & Responsibilities", snapshot?.expectations],
    ["Programme duration", snapshot?.programmeDuration],
    ["Compensation", snapshot?.compensation],
    ["One-time bonus", snapshot?.bonus],
    ["Incentive Policy", snapshot?.incentives],
    ["Training requirements", snapshot?.trainingRequirements],
    ["Rest and leave", snapshot?.restLeave],
    ["Exit conditions", snapshot?.exitConditions],
    ["Work Guidelines & Ethics", snapshot?.terms],
  ];
  const policies = snapshot?.preOffer?.policies as { key: string; title: string; text: string; version: string }[] | undefined;
  const context = browseContext(query);
  const versionId = typeof query.versionId === "string" ? query.versionId : "";
  const back = versionId ? <OpportunityBack href={opportunityHref(base, "opportunity-details", {versionId, ...context})}>Back to opportunity</OpportunityBack>
    : <OpportunityBack href={opportunityHref(base, "opportunities", context)}>Back to opportunities</OpportunityBack>;
  const listFailed = issued.status === "UNAVAILABLE" || accepted.status === "UNAVAILABLE";
  const failed = listFailed || result?.status === "UNAVAILABLE";
  const denied = result?.status === "UNAUTHORIZED" || (!records.length && !requested && (issued.status === "UNAUTHORIZED" || accepted.status === "UNAUTHORIZED"));
  const retry = opportunityHref(base, "opportunity-agreement", { ...context, ...(requested ? {reference:requested} : {}), ...(versionId ? {versionId} : {}) });
  const title = [snapshot?.jobTitle, snapshot?.title, records.find(row => row.reference === reference)?.title].find(value => typeof value === "string" && value.trim()) ?? "Assignment agreement";
  const shownFields = fields.filter(([, value]) => typeof value === "string" && value.trim());
  return <section className={layout.page + " " + theme.page}>{back}
    {offer && recruitment && reference ? <>
      <AgreementHeader title={title} company={typeof snapshot?.company === "string" ? snapshot.company : undefined}
        status={offer.expired ? "Expired" : titleForStatus(offer.status)}>
        <dl className={styles.dates}><div><dt>Version</dt><dd>{offer.number}</dd></div>
          {([["Issued", offer.issuedAt], ["Expires", offer.expiresAt], ["Accepted", offer.acceptedAt], ["Declined", offer.declinedAt]] as const).map(([label, date]) =>
            date && <div key={label}><dt>{label}</dt><dd><time dateTime={date.toISOString()}>{formatUserTime(date, recruitment.timezone ?? "UTC")}</time></dd></div>)}</dl>
      </AgreementHeader>
      <section className={layout.card + " " + styles.agreementTerms}><h2>Assignment terms</h2>
      <p>{canAccept ? "Read the terms before accepting this offer." : "Review the terms for this version of your assignment."}</p>
      {(shownFields.length > 0 || !!policies?.length) && <div className={styles.termList}>{shownFields.map(([name, value]) =>
        <Disclosure key={name} title={name}><p>{value}</p></Disclosure>)}
        {policies?.map(policy => <Disclosure key={policy.key} title={policy.title}><p>{policy.version}</p><p>{policy.text}</p></Disclosure>)}</div>}
      <Link className={styles.textAction} href={(realm === "jobs" ? base.startsWith("/sites/jobs") ? "/sites/jobs" : "" : "/app/nicejobs") + "/offers/" + encodeURIComponent(offer.reference)} download><Download size={16} aria-hidden="true"/>Download the full agreement</Link>
      {canAccept && <RecruitmentCommand realm={realm} label="Accept & Continue" command={{ operation: "ACCEPT_OFFER", reference, revision: recruitment.revision, offerReference: offer.reference, recordRevision: offer.revision }}>
        <Checkbox classNames={{ wrapper: styles.checkboxMark }} name="acceptTerms" value="on" isRequired>I have read and agree to the Opportunity Terms.</Checkbox>
      </RecruitmentCommand>}
      {offer.active && offer.status === "ACCEPTED" && realm === "jobs" && <LinkButton color="primary" href={earningPlanSetupHref(base)}>
        Continue to my earning plan <ArrowRight size={16}/>
      </LinkButton>}
      <Link href={base + "?view=my-applications&reference=" + encodeURIComponent(reference)}>View application and offer history <ArrowRight size={15}/></Link>
      </section></> : <section className={layout.card}><h1 className={layout.heading}>Opportunity agreement</h1>
      {!failed && <><h2>{denied ? "Agreement unavailable" : "No issued agreement available"}</h2>
        <p>{denied ? "Open one of your applications to review its offers." : "Your offer appears here after it has been issued to your account."}</p></>}
      <Link href={base + "?view=my-applications"}>My applications and offers</Link></section>}
    {failed && <Feedback tone="warning">{offer ? "Some agreement records could not be loaded." : "Agreement records could not be loaded."} <Anchor href={retry}>Retry agreements</Anchor></Feedback>}
    {records.some(row => row.reference !== reference) && <div className={styles.choices}>{records.filter(row => row.reference !== reference).map(row =>
      <Link key={row.reference} href={opportunityHref(base, "opportunity-agreement", { reference: row.reference, versionId: row.versionId, ...context })}>{row.title} · {titleForStatus(row.status)} <ArrowRight size={15}/></Link>)}</div>}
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
    <PlanningHeading title="Conversation practice" context={guide.title}/>
    {options.length > 0 && <nav className={styles.choices} aria-label="Practice topic">
      {(["communication", ...options] as const).map(key =>
        <Link key={key} href={route("practice-room", {topic:key})} aria-current={selected === key ? "page" : undefined}>{key === selected ? guide.title : practiceGuides[key].title}</Link>)}
    </nav>}
    {access.unavailable || context.navigation.status === "UNAVAILABLE"
      ? <Feedback>Your assigned practice topics could not all be checked. <Anchor href={route("practice-room",{...(topic && {topic}), ...(reference && {reference})})}>Try again</Anchor></Feedback>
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
