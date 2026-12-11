import planning from "@client/app/app/nicejobs/participant-planning.module.css";
import financeLayout from "@client/app/app/nicejobs/enrollments.module.css";
import { trainingDestination } from "@client/lib/nicejobs-training-navigation";
import { SupportRequests } from "./support-requests";
import { ParticipantCalendar } from "./participant-calendar";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { ProfileSkeleton, ResponseSkeleton, WorkspaceSkeleton } from "@client/components/ui/loading-skeleton";
import { ParticipantSectionIntro } from "./participant-section-intro";
import { participantLabels, participantPlanCopy } from "@client/lib/participant-language";
import { Suspense } from "react";
import { dashboardRead, participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import type { employeeService } from "@server/services/nicejobs/employee";
import { financeService } from "@server/services/nicejobs/finance";
import { DashboardShell } from "@client/app/app/nicejobs/dashboard-shell";
import { ParticipantSearch } from "./participant-search";
import { participantProgress } from "@server/services/nicejobs/journey-progress";
import { JourneyPlan } from "./journey-plan";
import { CandidateSpace } from "./candidate-space";
import { JobSpace } from "./job-space";
import { CandidateVision } from "./candidate-vision";
import { GoalsPanel } from "./goals-panel";
import { ExploreLoading, ExploreOpportunities } from "./explore-opportunities";
import { ApplicationWorkspace } from "./application-workspace";
import { OnboardingWorkspace } from "./onboarding-workspace";
import { EmployeeWorkspace } from "./employee-workspace";
import { FinanceWorkspace, financeViews } from "./finance-workspace";
import { KnowledgeWorkspace, knowledgeViews } from "./knowledge-workspace";
import { PerformanceWorkspace, performanceViews } from "./performance-workspace";
import { LeadWorkspace, leadViews } from "./lead-workspace";
import { NotificationCenter } from "./notification-center";
import { formatUserTime } from "@client/lib/timezone";
import { OverviewJourney } from "./overview-journey";
import { OverviewOpportunity } from "./overview-opportunity";
import { ShareResources } from "./share-resources";
import { OverviewProgress, ParticipantEarningPlan } from "./overview-progress";
import { OverviewProfile } from "./overview-profile";
import { OverviewSupport } from "./overview-support";

type Props = { homeHref: string; access: NonNullable<Parameters<typeof employeeService.navigation>[1]>; navigation?: Awaited<ReturnType<typeof employeeService.navigation>>; userId: string; realm: "corporate" | "jobs"; base: string; query: Record<string, string | string[] | undefined> };
export async function ParticipantDashboard({ userId, realm, base, homeHref, query, navigation, access }: Props) {
  const view = trainingDestination(typeof query.view === "string" ? query.view : "home", query);
  const context = await participantDashboard.context(userId, navigation, access), worker = context.navigation.data?.worker === true;
  const language = "en";
  const guidance = { timezone: context.account.timezone, participantId: context.account.participantId, canLearn: context.navigation.data?.training.own };
  const shared = { userId, realm, base, query };
  const href = (next: string) => `${base}?view=${next}`;
  const preferences = { vision: context.account.vision, target: context.account.target, minutes: context.account.journey?.preferences?.minutes, journey: context.account.journey };
  const space = { ...guidance, userId, base, worker, language, preferences };
  const plan = <>{context.account.journey?.plan && <JourneyPlan plan={context.account.journey.plan}/>}<CandidateVision language={language} vision={preferences.vision} realm={realm}><Suspense fallback={<ResponseSkeleton label={participantLabels(language).mentor} />}><CandidateSpace {...space} planOnly /></Suspense></CandidateVision>{worker && <GoalsPanel userId={userId} realm={realm} base={base} />}</>;
  const learn = (params: Props["query"]) => <OnboardingWorkspace {...shared} navigation={context.navigation.data?.training} language={language} query={params} />;
  const earnings = (params: Props["query"]) => <ParticipantEarnings {...shared} query={params} worker={worker} navigation={context.navigation.data} language={language} />;
  const overview = { ...shared, view, context, worker };
  let content;
  if (view === "progress-30") content = <Suspense fallback={<WorkspaceSkeleton label="Loading 30-day progress"/>}><ParticipantCalendar {...overview}/></Suspense>;
  else if (["home", "overview", "journey-map", "level-details", "missions", "mission-details"].includes(view)) {
    const label = view === "missions" ? "Loading your missions" : view === "journey-map" ? "Loading your journey" : view === "home" || view === "overview" ? "Loading Today" : "Loading your activity";
    content = <Suspense key={view} fallback={<WorkspaceSkeleton label={label}/>}><OverviewJourney {...overview} view={view === "overview" ? "home" : view} /></Suspense>;
  } else if (["practice-room", "training-resources", "opportunity-details", "opportunity-agreement"].includes(view)) {
    const label = view === "training-resources" ? "Loading your training" : view === "opportunity-agreement" ? "Loading your agreement" : "Loading the opportunity";
    content = view === "practice-room" ? <OverviewOpportunity {...overview}/> : <Suspense key={view} fallback={<WorkspaceSkeleton label={label}/>}><OverviewOpportunity {...overview}/></Suspense>;
  } else if (["admission-tracker", "earnings-overview", "monthly-review"].includes(view)) {
    content = view === "monthly-review" ? <Suspense fallback={<WorkspaceSkeleton label="Loading monthly review"/>}><OverviewProgress {...overview}/></Suspense> : <OverviewProgress {...overview}/>;
  } else if (view === "share-resources") content = <Suspense fallback={<WorkspaceSkeleton label="Loading resources"/>}><ShareResources {...overview}/></Suspense>;
  else if (view === "worker-help") content = <OverviewSupport {...overview} requests={<SupportRequests {...shared} after={typeof query.after === "string" ? query.after : undefined} caseId={typeof query.caseId === "string" ? query.caseId : undefined} historyCursor={typeof query.historyCursor === "string" ? query.historyCursor : undefined}/>} />;
  else if (view === "job-space") content = <JobSpace {...shared} worker={worker} />;
  else if (view === "search") {
    const search = typeof query.search === "string" ? query.search : "";
    content = <Suspense key={search} fallback={<WorkspaceSkeleton label="Searching your workspace"/>}><ParticipantSearch {...{base,userId,worker,search}}/></Suspense>;
  } else if (view === "notifications") {
    const read = query.read === "read" || query.read === "unread" ? query.read : undefined;
    content = <Suspense fallback={<WorkspaceSkeleton label="Loading notifications"/>}><NotificationCenter userId={userId} read={read} cursor={typeof query.cursor === "string" ? query.cursor : undefined}
      href={href("notifications")} realm={realm} timezone={context.account.timezone} language={language} /></Suspense>;
  } else if (view === "worker-profile") {
    content = <Suspense key={view} fallback={<ProfileSkeleton />}><OverviewProfile {...overview} /></Suspense>;
  }
  else if (view === "vision") content = <div className={planning.page} id="monthly-plan"><Suspense fallback={<WorkspaceSkeleton label="Loading your earning plan"/>}><ParticipantEarningPlan {...overview}/>{plan}</Suspense></div>;
  else if (view === "worker-wallet") content = <Suspense fallback={<WorkspaceSkeleton label="Loading your wallet"/>}>{earnings(query)}</Suspense>;
  else if (view === "opportunities") content = <Suspense fallback={<ExploreLoading />}><ExploreOpportunities userId={userId} base={base} query={query} /></Suspense>;
  else if (view === "apply" || view === "my-applications") content = <ApplicationWorkspace {...shared}/>;
  else if (["worker-statement", "worker-incentive-detail", "worker-payouts"].includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading financial records"/>}><FinanceWorkspace {...shared}/></Suspense>;
  else if (financeViews.includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading financial records"/>}><FinanceWorkspace {...shared}/></Suspense>;
  else if (view === "my-onboarding") content = <Suspense fallback={<WorkspaceSkeleton label="Loading training records"/>}>{learn({ ...query, view })}</Suspense>;
  else if (view === "my-day" && !worker) content = learn({ ...query, view });
  else if (view === "lead-detail") content = <Suspense fallback={<WorkspaceSkeleton label="Loading lead details"/>}><LeadWorkspace {...shared} requireOwn /></Suspense>;
  else if (view === "knowledge-detail") content = <Suspense key={String(query.versionId)} fallback={<WorkspaceSkeleton label="Loading content"/>}><KnowledgeWorkspace {...shared}/></Suspense>;
  else if (!worker) content = <section><h1>Your workspace</h1><Feedback>{context.navigation.status === "UNAVAILABLE" ? "Worker access could not be verified. Try again before continuing." : "Work tools require an authorized active worker assignment. Offer acceptance and training alone do not grant work access."}</Feedback><Link href={href("home")}>My Workspace</Link><Link href={href("my-onboarding")}>My learning</Link></section>;
  else if (view === "worker-resources" || view === "worker-messages") content = <Suspense key={view} fallback={<WorkspaceSkeleton label={view === "worker-messages" ? "Loading messages" : "Loading resources"}/>}><KnowledgeWorkspace {...shared}/></Suspense>;
  else if (knowledgeViews.includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading work instructions"/>}><KnowledgeWorkspace {...shared}/></Suspense>;
  else if (["worker-performance-detail","worker-performance-evidence","worker-pip"].includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading performance record"/>}><PerformanceWorkspace {...shared}/></Suspense>;
  else if (performanceViews.includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading performance records"/>}><PerformanceWorkspace {...shared}/></Suspense>;
  else if (["my-leads","my-followups"].includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading your lead queue"/>}><LeadWorkspace {...shared}/></Suspense>;
  else if (leadViews.includes(view)) content = <LeadWorkspace {...shared} />;
  else if (["my-day", "my-work", "worker-reports"].includes(view)) content = <Suspense key={view} fallback={<WorkspaceSkeleton label="Loading your work"/>}><EmployeeWorkspace {...shared}/></Suspense>;
  else content = <EmployeeWorkspace {...shared} />;
  return <DashboardShell homeHref={homeHref} language={language} base={base} view={view} name={context.account.name} email={context.account.email} notifications={{
    status: context.notifications.status, count: context.notifications.data?.length ?? 0,
    items: (context.notifications.data ?? []).slice(0, 3).map(row => ({
      id: String(row.id), title: String(row.title ?? ""), message: String(row.message ?? ""),
      date: row.createdAt instanceof Date ? formatUserTime(row.createdAt, context.account.timezone) : ""
    }))
  }}>{content}</DashboardShell>;
}

async function ParticipantEarnings({ worker, navigation, language, ...shared }: Pick<Props, "userId" | "base" | "query" | "realm"> & {
  worker: boolean; navigation: Props["navigation"] | null; language: string;
}) {
  if (worker) return <><FinanceWorkspace {...shared}/><Suspense fallback={<ResponseSkeleton label="Loading work progress"/>}>
    <WalletProgress userId={shared.userId} base={shared.base}/></Suspense></>;
  const { userId, base } = shared;
  const href = (view: string) => `${base}?view=${view}`;
  const walletStatus = navigation
    ? navigation.canReadOwnWallet ? "AVAILABLE" : "UNAUTHORIZED"
    : (await dashboardRead(() => financeService.list(userId, { limit: 1 }))).status;
  return walletStatus === "AVAILABLE" ? <FinanceWorkspace {...shared} /> : <ParticipantSectionIntro kind="earnings" title={participantLabels(language).earnings}
    message={walletStatus === "UNAVAILABLE" ? "Financial records are temporarily unavailable. Try again later." : participantPlanCopy(language).earningsGate}
    actions={[{ href: href(walletStatus === "UNAVAILABLE" ? "worker-wallet" : "home"), label: walletStatus === "UNAVAILABLE" ? participantLabels(language).retry : participantLabels(language).today }, ...(navigation?.training.own ? [{ href: href("my-onboarding"), label: participantLabels(language).learn }] : [])]} />;
}

async function WalletProgress({ userId, base }: { userId: string; base: string }) {
  const progress = await dashboardRead(() => participantProgress(userId));
  const data = progress.data;
  return <section className={financeLayout.page}><div className={financeLayout.panel}><h2>My progress</h2>
    {data ? <>
      <dl className={financeLayout.facts}>{[
        ["Training activities completed", data.completed], ["Leads handled", data.handled],
        ["Verified genuine enquiries", data.enquiries], ["Verified qualifying admissions", data.admissions],
      ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count ?? "Unavailable"}</dd></div>)}</dl>
      <h3>Day 30 review</h3>
      {data.review ? <><p>{data.review.feedback}</p>{data.review.decision && <p>{data.review.decision.direction.toLowerCase()} · {data.review.decision.nextMonth}</p>}</> :
        <p>Your reviewer’s decision and next steps will appear here after the assessment.</p>}
      <Link href={base + "?view=vision"}>My plan and next month’s goals</Link>
    </> : <Feedback>Progress records are temporarily unavailable.</Feedback>}
  </div></section>;
}
