import { JobJourney } from "./job-journey";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { trainingJobsHref } from "@server/services/nicejobs/in-house-opportunity";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { ArrowLeft, ArrowRight, BookOpenCheck, BriefcaseBusiness, FileText, Wallet } from "lucide-react";
import { applicationService } from "@server/services/nicejobs/applications";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { employeeService } from "@server/services/nicejobs/employee";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { ApplicationWorkspace } from "./application-workspace";
import { OnboardingWorkspace } from "./onboarding-workspace";
import { EmployeeWorkspace } from "./employee-workspace";
import { Suspense } from "react";
import { WorkspaceSkeleton } from "@client/components/ui/loading-skeleton";
import { KnowledgeWorkspace } from "./knowledge-workspace";
import { applicationStage } from "@client/lib/nicejobs-application-stage";
import { referralService, linkUrl } from "@server/services/nicejobs/referrals";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import styles from "@client/app/app/nicejobs/job-space.module.css";

type Props = { userId: string; realm: "corporate" | "jobs"; base: string; query: Record<string, string | string[] | undefined>; worker: boolean };

export async function JobSpace({ userId, realm, base, query, worker }: Props) {
  const reference = typeof query.reference === "string" ? query.reference : "";
  const applicationsHref = base+"?view=my-applications";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reference)) return <section className={styles.overview}><h1>My assignment</h1><p>Select an application to open its job space.</p><Link href={applicationsHref}>My applications</Link></section>;
  const application = await dashboardRead(() => applicationService.detail(userId, reference, true));
  if (!application.data) return <section className={styles.overview}><h1>Job space unavailable</h1><Feedback>{application.status === "UNAUTHORIZED" ? "This job does not belong to your account." : "We could not load this job right now."}</Feedback>{application.status === "UNAVAILABLE" && <Anchor href={base+"?"+new URLSearchParams({view:"job-space",reference,...(typeof query.tab==="string" && {tab:query.tab})})}>Retry assignment</Anchor>}<Link href={applicationsHref}>My applications</Link></section>;
  const job = application.data;
  const enrollment = job.status === "OFFER_ACCEPTED" ? await dashboardRead(() => onboardingService.enrollment(userId, reference)) : null;
  const assigned = worker ? await dashboardRead(() => employeeService.applicationAssignment(userId,reference)) : null;
  const workIdentity = assigned?.data;
  const activeAssignment = !!workIdentity;
  const workReadStatus = assigned?.status;
  const tabs = ["overview", ...(realm === "jobs" && job.status === "OFFER_ACCEPTED" ? ["journey"] : []), "application", ...(enrollment?.data ? ["today"] : []), ...(activeAssignment || enrollment?.data ? ["training"] : []), ...(activeAssignment ? ["work-id", "work", "resources", "referrals", "earnings"] : [])];
  const requested = typeof query.tab === "string" ? query.tab : "overview";
  const tab = tabs.includes(requested) ? requested : "overview";
  const href = (next: string) => `${base}?view=job-space&reference=${encodeURIComponent(reference)}&tab=${next}`;
  const shared = { userId, realm, base, query: { ...query, reference } };
  const levelHref = base + "?" + new URLSearchParams({ view: "level-details", job: journeyJobKey(job.code, job.postingRoleId) });
  const trainingState = realm === "jobs" ? <Link href={levelHref}>View level and job lessons</Link>
    : enrollment?.status === "UNAVAILABLE" ? "Training information is temporarily unavailable. Try again later." : enrollment?.status === "UNAUTHORIZED" ? "Training is not available to this account." : job.status === "OFFER_ACCEPTED" ? "Your training enrollment is being prepared automatically from the accepted offer." : "Training opens automatically after an accepted offer.";
  const workState = workReadStatus === "UNAVAILABLE" ? "Work access could not be checked right now. Try again later." : workReadStatus === "UNAUTHORIZED" ? "Work is not authorized for this account." : "Work opens after separate readiness and activation approval.";
  return <div className={styles.space}>
    <Link className={styles.back} href={`${base}?view=home`}><ArrowLeft size={17} aria-hidden="true" /> My Workspace</Link>
    <header className={styles.header}><div className={styles.icon}><BriefcaseBusiness size={26} aria-hidden="true" /></div><div><p>{job.company} / {job.division}</p><h1>{job.title}</h1><span>{activeAssignment ? "Active work assignment" : `Application: ${applicationStage(job.status)} / ${job.status.replaceAll("_", " ").toLowerCase()}`}</span></div></header>
    <nav className={styles.tabs} aria-label={`${job.title} space`}>{tabs.map(item => <Link key={item} href={href(item)} aria-current={tab === item ? "page" : undefined}>{item === "journey" ? "Job lessons" : item[0].toUpperCase() + item.slice(1)}</Link>)}</nav>
    {tab === "overview" && <div className={styles.overview}><section><h2>Your next step</h2><p>{activeAssignment ? "Continue your practical training jobs and record the evidence each job needs." : enrollment?.data ? "Open Today for your lesson, practice, report and reviewer feedback." : job.nextStep}</p><Link href={href(activeAssignment ? "training" : enrollment?.data ? "today" : "application")}>Continue <ArrowRight size={17} aria-hidden="true" /></Link></section><section><h2>In this job space</h2><p><FileText size={18} aria-hidden="true" /> Application and decisions</p><p role={enrollment && enrollment.status !== "AVAILABLE" ? "status" : undefined}><BookOpenCheck size={18} aria-hidden="true" /> {activeAssignment ? "Practical training jobs" : enrollment?.data ? `Training: ${enrollment.data.status.replaceAll("_", " ").toLowerCase()}` : trainingState}</p><p role={workReadStatus ? "status" : undefined}><BriefcaseBusiness size={18} aria-hidden="true" /> {activeAssignment ? "Work tools available" : workState}</p><p><Wallet size={18} aria-hidden="true" /> {activeAssignment ? "Wallet records are shown separately from payout status" : "Earnings are not available before worker activation"}</p></section></div>}
    {tab === "journey" && <JobJourney userId={userId} base={base} reference={reference} query={query}/>}
    {tab === "application" && <ApplicationWorkspace {...shared} query={{ ...shared.query, view: "my-applications" }} />}
    {tab === "today" && enrollment?.data && <OnboardingWorkspace {...shared} query={{ ...shared.query, view: "my-day" }} />}
    {tab === "training" && workIdentity && <section className={styles.overview}><div><h2>Practical training</h2>
      <p>Complete your assigned small jobs for {job.title}.</p>
      <Link href={trainingJobsHref(base, workIdentity.id, job.code)}>Open training jobs <ArrowRight size={16}/></Link></div></section>}
    {tab === "training" && enrollment?.data && <OnboardingWorkspace {...shared} query={{ ...shared.query, view: "my-onboarding" }} />}
    {tab === "work-id" && workIdentity && <section className={styles.overview}><div><h2>Work ID</h2><p>This private work identity is linked to your active, approved assignment. It is not a government ID or proof of payment.</p><dl><dt>Name</dt><dd>{workIdentity.name}</dd><dt>Role</dt><dd>{workIdentity.title}</dd><dt>Company</dt><dd>{workIdentity.company}</dd><dt>Assignment reference</dt><dd>{workIdentity.id}</dd><dt>Start date</dt><dd>{workIdentity.startDate ? workIdentity.startDate.toISOString().slice(0, 10) + " UTC" : "Not recorded"}</dd></dl></div></section>}
    {tab === "work" && workIdentity && <EmployeeWorkspace {...shared} query={{ ...shared.query, view: "my-day",workspaceId:workIdentity.id }} />}
    {tab === "resources" && workIdentity && <Suspense fallback={<WorkspaceSkeleton label="Loading job resources"/>}><KnowledgeWorkspace {...shared} query={{ ...shared.query, view: "worker-resources", from: "job-space", assignmentId: workIdentity.id }}/></Suspense>}
    {tab === "referrals" && activeAssignment && <ReferralSpace userId={userId} realm={realm} assignmentId={workIdentity!.id} />}
    {tab === "earnings" && activeAssignment && <section className={styles.overview}><h2>Wallet</h2><p>Your wallet may include other authorized work. Verified earnings, pending amounts and payout status are separate; a recorded amount does not mean it was paid.</p><Link href={`${base}?view=worker-wallet`}>Open Wallet <ArrowRight size={17} aria-hidden="true" /></Link></section>}
  </div>;
}

async function ReferralSpace({ userId, realm, assignmentId }: { userId: string; realm: string; assignmentId: string }) {
  const result = await dashboardRead(() => referralService.own(userId,assignmentId));
  if (!result.data || result.data.assignment.id !== assignmentId) return <section className={styles.overview}><h2>My referral link</h2><Feedback>Referral access is unavailable for this account.</Feedback></section>;
  const outcomes = result.data.outcomes;
  return <section className={styles.overview}><div><h2>My referral link</h2><p>Share only with interested people who consent to being contacted. A click or application does not create verified earnings.</p>{!result.data.available ? <Feedback>The admission platform or link needs manager review. Do not share an unapproved link.</Feedback> : result.data.link ? <p><Anchor href={linkUrl(result.data.link.destination, result.data.link.token)} rel="noopener noreferrer" target="_blank">Open approved referral link</Anchor></p> : <JobForm realm={realm} operation="referral-link" id={assignmentId} label="Create my link" />}</div><div><h3>Admission outcomes</h3><p>These are company records, not wallet credits or payment confirmation.</p><dl><dt>Awaiting verification</dt><dd>{outcomes.PENDING_VERIFICATION ?? 0}</dd><dt>Verified by an independent reviewer</dt><dd>{outcomes.VERIFIED ?? 0}</dd><dt>Rejected</dt><dd>{outcomes.REJECTED ?? 0}</dd><dt>Reversed</dt><dd>{outcomes.REVERSED ?? 0}</dd></dl></div></section>;
}
