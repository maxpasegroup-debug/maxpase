import { registrationDirectory } from "@server/services/nicejobs/registration-directory";
import { RegistrationReview } from "./registration-review";
import workspaceStyles from "@client/app/app/nicejobs/admin-management.module.css";
import { Suspense } from "react";
import { AdminWorkspaceBoundary, AdminWorkspaceLoading, AdminWorkspaceNotice } from "@client/app/app/nicejobs/admin-workspace-state";
import { SupportRequests } from "./support-requests";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { randomUUID } from "node:crypto";
import { Building2, BookOpen, LibraryBig, BriefcaseBusiness, Users, Wallet, ClipboardList, ChartNoAxesCombined, LayoutDashboard } from "lucide-react";
import { AccessError } from "@server/services/authorization/engine";
import { ZodError } from "zod";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";
import { resolveControlWorkspace, niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { NiceJobsWorkspace } from "./workspace";
import { ApplicationWorkspace } from "./application-workspace";
import { OnboardingWorkspace } from "./onboarding-workspace";
import { EmployeeWorkspace } from "./employee-workspace";
import { FinanceWorkspace, financeViews } from "./finance-workspace";
import { PerformanceWorkspace, performanceViews } from "./performance-workspace";
import { KnowledgeWorkspace, knowledgeViews } from "./knowledge-workspace";
import { LeadWorkspace, leadViews } from "./lead-workspace";
import { WorkforceControlWorkspace, workforceControlViews } from "./workforce-control-workspace";
import { BossSia } from "@client/app/app/nicejobs/boss-sia";
import { CompanyRegistry } from "./registry-workspace";
import { ProductRegistry } from "@client/app/app/nicejobs/product-registry";
import { BossJobSetup } from "./boss-job-setup";
import { MonthlyActivityPlansWorkspace } from "./monthly-activity-plans-workspace";
import { trainingDestination } from "@client/lib/nicejobs-training-navigation";
import { AdvisorTrainingManagement } from "./advisor-training";
import { ProgrammeManagement } from "./programme-management";
import { AdminNotifications } from "./admin-notifications";
import { AdminRecordSearch } from "./admin-record-search";
import { ParticipantManagementWorkspace } from "./participant-management-workspace";
import { participantManagement } from "@server/services/nicejobs/participant-management";
import { MentorWorkspace } from "./mentor-workspace";
import { AnalyticsWorkspace } from "./analytics-workspace";
import { AdminAuditHistory } from "./admin-audit-history";
import { AdmissionsReview } from "./admissions-review";
import { IntroVideoSettings } from "@client/app/app/nicejobs/intro-video-settings";
import { niceJobsIntroMedia } from "@server/services/nicejobs/intro-media";
import { OfficeAdminDashboard } from "@client/app/app/nicejobs/office-admin-dashboard";
import { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import { DirectorDashboard, DirectorWorkspaceShell } from "@client/app/app/nicejobs/director-dashboard";

const icons = { office: LayoutDashboard, companies: Building2, programmes: BookOpen, resources: LibraryBig, opportunities: BriefcaseBusiness, incentives: Wallet, participants: Users, admissions: ClipboardList, reports: ChartNoAxesCombined };
export async function BossWorkspace({ userId, realm, base, homeHref, accountName, accountEmail, accountRole, query }: { accountName?: string; accountEmail?: string; accountRole?: string; homeHref: string; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const requested = typeof query.view === "string" ? trainingDestination(query.view, query) : undefined;
  const scope = Object.fromEntries(["companyId", "divisionId"].flatMap(key => typeof query[key] === "string" && query[key] ? [[key, query[key]]] : []));
  try {
    const nav = await niceJobsControlPanel.navigation(userId, scope);
    const workspace = resolveControlWorkspace(nav.groups, requested, realm === "jobs" ? "office-admin" : "workforce-command");
    if (!workspace) throw new AccessError("This section is not authorized");
    const { view, current } = workspace;
    const group = current.key;
    const scopedQuery = { ...query, companyId: nav.companyId };
    const href = (destination: string) => niceJobsControlHref(base, destination, scopedQuery);
    const assistance = ["office-admin", "workforce-command", "boss-system","training-management"].includes(view) ? await niceJobsControlPanel.assistance(userId, scope,view==="training-management") : null;
    const props = { userId, realm, base, adminViews: realm === "jobs" ? nav.groups.flatMap(group => group.entries.map(entry => entry.view)) : undefined, query: { ...scopedQuery, view, control: "boss", ...(view === "content-management" && nav.divisionId ? { organizationId: nav.divisionId } : {}) } };
    const introMedia = view === "intro-video" ? await niceJobsIntroMedia.listForBoss(userId) : null;
    const allowedHref = (destination: string) => nav.groups.some(g => g.entries.some(e => e.view === destination)) ? href(destination) : undefined;
    const isDirectorOverview = view === "office-admin" && realm === "jobs";
    const [directorData, incompleteProfileCount, registrationReviews, hasUnreadNotifications] = await Promise.all([
      isDirectorOverview ? workforceCommandCenter.executiveOverview(
        userId, scope.divisionId ? { divisionId: scope.divisionId } : {}, { from: query.registrationFrom, to: query.registrationTo, opportunity: query.opportunity },
      ) : null,
      isDirectorOverview && allowedHref("registered-participants") ? participantManagement.incompleteProfileCount(userId, scope) : null,
      isDirectorOverview && allowedHref("registration-review") ? registrationDirectory.reviewCounts(userId, scope.divisionId) : null,
      realm === "jobs" && allowedHref("admin-notifications")
        ? adminWorkspaceTools.hasUnreadNotifications(userId, { ...scope, companyId: nav.companyId })
          .catch((error: unknown) => {
            if (!(error instanceof AccessError)) console.warn("Nice Jobs admin unread indicator unavailable");
            return false;
          })
        : false,
    ]);
    const companiesHref = allowedHref("founder-companies");
    const productsHref = allowedHref("founder-programmes");
    const setupHref = allowedHref("job-setup");
    const content = view === "participant-support-queue" ? <SupportRequests userId={userId} base={base} realm={realm} staff caseId={typeof query.caseId === "string" ? query.caseId : undefined} caseStatus={typeof query.caseStatus === "string" ? query.caseStatus : undefined} historyCursor={typeof query.historyCursor === "string" ? query.historyCursor : undefined} after={typeof query.after === "string" ? query.after : undefined}/> : directorData && assistance ? <DirectorDashboard groups={nav.groups} base={base} query={scopedQuery} data={directorData} registrationReviews={registrationReviews} incompleteProfileCount={incompleteProfileCount} assistance={assistance} realm={realm} division={nav.division} /> : view === "office-admin" ? <OfficeAdminDashboard groups={nav.groups} base={base} query={scopedQuery} /> : view === "intro-video" ? <IntroVideoSettings items={introMedia?.items ?? []} organizationId={introMedia?.organizationId ?? ""} base={base} realm={realm} />
      : view === "founder-companies" ? <CompanyRegistry base={base} selected={typeof query.registrySection === "string" ? query.registrySection : undefined} realm={realm} divisionId={scope.divisionId} data={await niceJobsControlPanel.companyRegistry(userId, scope)} productsHref={productsHref} setupHref={setupHref} />
      : view === "founder-programmes" ? <ProductRegistry realm={realm} data={await niceJobsControlPanel.productRegistry(userId, scope)} company={nav.company} division={nav.divisionId ? nav.division : undefined} companiesHref={companiesHref} setupHref={setupHref} />
      : view === "job-setup" ? <BossJobSetup userId={userId} realm={realm} templatesHref={href("templates")} companiesHref={companiesHref} productsHref={productsHref} /> : view === "admin-reports" ? <AnalyticsWorkspace {...props} views={nav.groups.flatMap(g => g.entries.map(e => e.view))} />
       : view === "registration-review" ? <RegistrationReview {...props}/>
       : ["registered-participants", "staff-access"].includes(view) ? <ParticipantManagementWorkspace {...props} view={view}/>
      : view === "admin-search" ? <AdminRecordSearch {...props}/>
      : view === "admin-notifications" ? <AdminNotifications {...props}/>
      : view === "monthly-activity-plans" ? <MonthlyActivityPlansWorkspace {...props}/>
      : view === "programme-management" ? <ProgrammeManagement {...props}/>
      : view === "admin-communications" ? <KnowledgeWorkspace {...props} query={{ ...props.query, view: "admin-communications", management: "true", kind: "COMMUNICATION", ...(nav.divisionId && { organizationId: nav.divisionId }) }}/>
      : view === "mentor-control" ? <MentorWorkspace {...props} />
      : view === "admin-audit" ? <AdminAuditHistory {...props} />
      : view === "admissions" ? <AdmissionsReview {...props} /> : view === "boss-system" ? <section className="nj-boss-system"><h1>System and launch readiness</h1>
      <dl className="nj-detail"><div><dt>TARA preparation</dt><dd>{assistance?.state.replaceAll("_", " ")}</dd></div><div><dt>Scheduled processing</dt><dd>Not configured / explicit authorized processing only</dd></div><div><dt>External WhatsApp delivery</dt><dd>Not configured / provider contract and live verification required</dd></div><div><dt>Payout delivery</dt><dd>Not configured / payout intents are not transferred funds</dd></div><div><dt>Real participant pilot</dt><dd>Not verified / manager and participant sign-off required</dd></div></dl>
      <h2>Settings and audit</h2><nav aria-label="Available settings"><ul>{[
        ["intro-video", "Introduction media"], ["programme-management", "Journey and published missions"],
        ["mentor-control", "Mentor practice settings"], ["finance-policies", "Incentive policy versions"],
        ["admin-communications", "Participant communications"], ["staff-access", "Staff access and roles"],
        ["automation-workflows", "Reviewed workflows"], ["admin-audit", "Audit history and export"],
      ].map(([destination, label]) => { const url = allowedHref(destination); return url ? <li key={destination}><Link href={url}>{label}</Link></li> : null; })}</ul></nav>
      <h2>Human decision boundaries</h2><ul><li>Offers require management approval; acceptance records the candidate and immutable policy versions.</li><li>Activation requires readiness evidence and an authorized human.</li><li>Compensation rules, incentive decisions and settlements retain their independent approvals.</li><li>External messages require a verified provider, current consent, an approved policy and independent human approval followed by explicit dispatch confirmation.</li></ul>
      {realm === "corporate" && <p><Link href="/app/communications">Open separately authorized communication controls</Link></p>}
    </section> : workforceControlViews.includes(view) ? <WorkforceControlWorkspace {...props} /> : financeViews.includes(view) ? <FinanceWorkspace {...props} /> : performanceViews.includes(view) ? <PerformanceWorkspace {...props} /> : knowledgeViews.includes(view) ? <KnowledgeWorkspace {...props} /> : leadViews.includes(view) ? <LeadWorkspace {...props} /> : ["active-workforce", "worker-detail", "activation"].includes(view) ? <EmployeeWorkspace {...props} /> : view === "training-management" && realm === "jobs" ? <AdvisorTrainingManagement {...props}/> : ["onboarding", "my-reviews", "training-management"].includes(view) ? <OnboardingWorkspace {...props} /> : view === "applications" ? <ApplicationWorkspace {...props} /> : <NiceJobsWorkspace {...props} />;
    const controlContent = <div id="nicejobs-control-content" tabIndex={-1} className={realm === "jobs" && view !== "office-admin" ? workspaceStyles.operations : undefined}>
      {content}
      {assistance && !(realm === "jobs" && (view === "office-admin" || view === "training-management" && assistance.state !== "AVAILABLE")) && (assistance.state === "AVAILABLE" ? <BossSia realm={realm} base={base} companyId={nav.companyId} divisionId={nav.divisionId} requestKey={randomUUID()} training={view==="training-management"} /> : <p>TARA preparation: {assistance.state.replaceAll("_", " ").toLowerCase()}. Existing human workflows remain available.</p>)}
    </div>;
    if (realm === "jobs") {
      const title = current.entries.find(entry => entry.view === view)?.label ?? current.label;
      return <DirectorWorkspaceShell preferenceScope={JSON.stringify([userId, nav.companyId, nav.divisionId])} hasUnreadNotifications={hasUnreadNotifications} accountName={accountName} accountEmail={accountEmail}
        accountRole={accountRole} homeHref={homeHref} groups={nav.groups} activeView={view} base={base} company={nav.company} division={nav.division} query={scopedQuery}>
        <AdminWorkspaceBoundary key={view} title={title}>
          <Suspense fallback={<AdminWorkspaceLoading/>}>{controlContent}</Suspense>
        </AdminWorkspaceBoundary>
      </DirectorWorkspaceShell>;
    }
    return <div className="nj-boss-panel"><Anchor className="nj-boss-skip" href="#nicejobs-control-content">Skip to workspace</Anchor><header className="nj-boss-heading"><p>AIRA Career Hub</p><h1>{realm === "jobs" ? "NICEJOBS Director workspace" : "Nice Jobs control panel"}</h1><p>{nav.company} / {nav.division}</p></header>
      <nav className="nj-boss-groups" aria-label="Nice Jobs control sections">{nav.groups.map(g => { const Icon = icons[g.key as keyof typeof icons]; return <Link key={g.key} href={href(g.entries[0].view)} aria-current={g.key === group ? "page" : undefined}><Icon size={20} aria-hidden="true" />{g.label}</Link>; })}</nav>
      <nav className="nj-boss-subnav" aria-label={`${current.label} workspaces`}>{current.entries.map(entry => <Link key={entry.view} href={href(entry.view)} aria-current={entry.view === view ? "page" : undefined}>{entry.label}</Link>)}</nav>
      <p className="nj-boss-breadcrumb"><Link href={href(nav.groups[0].entries[0].view)}>Control panel</Link> / {current.label} / {current.entries.find(e => e.view === view)?.label ?? "Record details"}</p>
      {controlContent}
    </div>;
  } catch (error) {
    if (error instanceof ZodError && error.issues.some(issue => issue.path[0] === "opportunity")) {
      const target = new URL(niceJobsControlHref(base, requested === "admin-reports" ? requested : "office-admin", scope), "https://nicejobs.local");
      for (const key of ["registrationFrom", "registrationTo"]) if (typeof query[key] === "string") target.searchParams.set(key, query[key]);
      if (realm === "jobs") return <AdminWorkspaceNotice title="Opportunity filter unavailable" message="Choose an opportunity from the dashboard." href={target.pathname + target.search + "#opportunity-metrics"} action="Show all opportunities"/>;
      return <section className="nj-workspace"><h1>Opportunity filter unavailable</h1><p>Choose an opportunity from the dashboard.</p>
        <Link href={target.pathname + target.search + "#opportunity-metrics"}>Show all opportunities</Link></section>;
    }
    if (error instanceof AccessError || error instanceof ZodError || error instanceof NiceJobsUnavailable) {
      const message = error instanceof ZodError ? "These scope filters are invalid." : error instanceof NiceJobsUnavailable ? "Career Hub configuration is unavailable." : "This management scope is not authorized for your account.";
      if (realm === "jobs") return <AdminWorkspaceNotice title="Nice Jobs control panel" message={message} href={base} action="Return to your gateway"/>;
      return <section className="nj-workspace"><h1>Nice Jobs control panel</h1><Feedback tone="danger">{message}</Feedback><Link href={base}>Return to your gateway</Link></section>;
    }
    throw error;
  }
}
