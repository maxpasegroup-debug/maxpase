import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { currentRegistrationStep, registrationApproved, registrationPath } from "@server/services/nicejobs/registration-access";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { ParticipantPending } from "@client/app/app/nicejobs/participant-pending";
import { participantEntry } from "@client/lib/participant-navigation";
import { redirect, notFound } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getAuthorizedPortalSession, getRegistrationIdentity, getLegacyJobsAdmin } from "@server/services/portals/session";
import { portalService } from "@server/services/portals/service";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";
import { ApplicationWorkspace } from "@server/views/app/nicejobs/application-workspace";
import { OnboardingWorkspace } from "@server/views/app/nicejobs/onboarding-workspace";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { employeeService } from "@server/services/nicejobs/employee";
import { KnowledgeWorkspace, knowledgeViews } from "@server/views/app/nicejobs/knowledge-workspace";
import { PerformanceWorkspace, performanceViews } from "@server/views/app/nicejobs/performance-workspace";
import { LeadWorkspace, leadViews } from "@server/views/app/nicejobs/lead-workspace";
import { EmployeeWorkspace } from "@server/views/app/nicejobs/employee-workspace";
import { FinanceWorkspace, financeViews } from "@server/views/app/nicejobs/finance-workspace";
import { requirePortalAccess } from "@server/services/portals/policy";
import { prisma } from "@server/models/db";
import { isGatewayRecordView } from "@client/lib/gateway-records";
import { GatewayRecords } from "@server/views/app/nicejobs/gateway-records";
import { isNiceJobsControlView } from "@client/lib/nicejobs-control-navigation";
import { ParticipantDashboard } from "@server/views/app/nicejobs/participant-dashboard";
import { isParticipantDashboardView } from "@client/lib/nicejobs-dashboard";
import { jobsPinNextPath } from "@client/lib/jobs-pin-navigation";
import { allowDemo, demoCookie } from "@server/services/demo/access";
import { cookies, headers } from "@server/http/context";

const views = ["overview", "programs", "projects", "tasks", "goals"];
export default async function Gateway({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { site, paths } = await requestPortal((await params).site), query = await searchParams;
  const view = typeof query.view === "string" ? query.view : "overview";
  if (site.id === "jobs" && (view === "mentor" || view === "worker-sia")) redirect(paths.gateway + "?view=home");
  const adminRequest = query.control === "boss" || isNiceJobsControlView(view, query);
  if (site.id === "jobs" && adminRequest) {
    const target = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach(item => target.append(key, item));
      else if (value !== undefined) target.set(key, value);
    }
    redirect(paths.admin + "?" + target);
  }
  if (site.id === "jobs" && process.env.NODE_ENV === "development" && allowDemo((await headers()).get("host"))) {
    const jar = await cookies();
    if (query.demo === "rahul" || jar.get(demoCookie)?.value) {
      const { LocalDemoGateway } = await import("@server/views/app/nicejobs/demo-dashboard");
      return <LocalDemoGateway query={query} base={paths.gateway} homeHref={paths.home}/>;
    }
  }
  const authorized = site.id === "jobs" ? await getRegistrationIdentity(site, true) : await getAuthorizedPortalSession(site);
  if (!authorized) {
    if (site.id === "jobs" && (await getAuthorizedPortalSession(site, false, "admin") || await getLegacyJobsAdmin(site))) {
      redirect(view === "my-onboarding" ? paths.admin + "?view=onboarding" : paths.admin);
    }
    redirect(paths.login);
  }
  const { session, access } = authorized;
  if (site.id === "jobs" && session.needsJobsPinActivation) {
    const candidate = await prisma.user.findUnique({ where: { id: session.userId }, select: { jobsPhone: true } });
    redirect(jobsPinNextPath(paths.login, candidate?.jobsPhone ?? null));
  }
  if (site.id === "jobs") {
    const step = await currentRegistrationStep(session.userId);
    if (!registrationApproved(step)) redirect(registrationPath(step, paths));
  }
  await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
  const navigation = site.id === "jobs" && !query.view ? await employeeService.navigation(session.userId, access) : undefined;
  if (site.id === "jobs" && isParticipantDashboardView(typeof query.view === "string" ? query.view : undefined, query)) {
    return <ParticipantDashboard homeHref={paths.home} access={access} navigation={navigation} userId={session.userId} realm="jobs" base={paths.gateway} query={query} />;
  }
  if (site.id === "jobs" && (!query.view || ["my-day", "my-work", "worker-reports", "worker-wallet", "worker-resources", "worker-help"].includes(view))) {
    await requirePortalAccess(prisma, session.userId, "jobs");
    const nav = navigation ?? await employeeService.navigation(session.userId);
    const entry = participantEntry(nav.worker, nav.worker ? false : (await onboardingService.navigation(session.userId)).own, typeof query.view === "string" ? query.view : undefined);
    if (entry) {
      if (entry === "PENDING") return <main className="portal-workspace portal-jobs"><header className="portal-header"><Link href={paths.home} aria-label="NICEJOBS home"><NiceJobsLogo themed /></Link><Form action={portalLogoutAction}><HiddenField name="site" value="jobs" /><Button type="submit"><FormPendingLabel>Sign out</FormPendingLabel></Button></Form></header><ParticipantPending userId={session.userId} base={paths.gateway} view={view} /></main>;
      return <main className="portal-workspace portal-jobs"><header className="portal-header"><Link href={paths.home} aria-label="NICEJOBS home"><NiceJobsLogo themed /></Link><Form action={portalLogoutAction}><HiddenField name="site" value="jobs" /><Button type="submit"><FormPendingLabel>Sign out</FormPendingLabel></Button></Form></header><OnboardingWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={{ ...query, view: "my-day" }} /></main>;
    }
  }
  if (site.id === "jobs" && financeViews.includes(view)) { await requirePortalAccess(prisma, session.userId, "jobs"); return <main className="portal-workspace portal-jobs"><FinanceWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>; }
  if (site.id === "jobs" && performanceViews.includes(view)) { await requirePortalAccess(prisma, session.userId, "jobs"); return <main className="portal-workspace portal-jobs"><PerformanceWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>; }
  if (site.id === "jobs" && knowledgeViews.includes(view)) { await requirePortalAccess(prisma, session.userId, "jobs"); return <main className="portal-workspace portal-jobs"><KnowledgeWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>; }
  if (site.id === "jobs" && leadViews.includes(view)) { await requirePortalAccess(prisma, session.userId, "jobs"); return <main className="portal-workspace portal-jobs"><LeadWorkspace requireOwn userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>; }
  if (site.id === "jobs" && (["my-day", "my-work", "worker-training", "worker-resources", "worker-profile", "worker-reports", "worker-help"].includes(view) || !query.view && (await employeeService.navigation(session.userId)).worker)) {
    await requirePortalAccess(prisma, session.userId, "jobs");
    return <main className="portal-workspace portal-jobs"><header className="portal-header"><Link href={paths.home} aria-label="NICEJOBS home"><NiceJobsLogo themed /></Link><Form action={portalLogoutAction}><HiddenField name="site" value="jobs" /><Button type="submit"><FormPendingLabel>Sign out</FormPendingLabel></Button></Form></header><EmployeeWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>;
  }
  if (site.id === "jobs" && view === "my-onboarding") return <main className="portal-workspace portal-jobs"><header className="portal-header"><Link href={paths.gateway} aria-label="Nice Jobs gateway"><NiceJobsLogo themed /> Gateway</Link><Form action={portalLogoutAction}><HiddenField name="site" value="jobs" /><Button type="submit" color="primary" className="portal-button"><FormPendingLabel>Sign out</FormPendingLabel></Button></Form></header><OnboardingWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>;
  if (site.id === "jobs" && ["opportunities", "my-applications"].includes(view)) return <main className="portal-workspace portal-jobs"><header className="portal-header"><Link href={paths.gateway} aria-label="Nice Jobs gateway"><NiceJobsLogo themed /> Gateway</Link><Form action={portalLogoutAction}><HiddenField name="site" value="jobs" /><Button type="submit" color="primary" className="portal-button"><FormPendingLabel>Sign out</FormPendingLabel></Button></Form></header><ApplicationWorkspace userId={session.userId} realm="jobs" base={paths.gateway} query={query} /></main>;
  if (!views.includes(view)) notFound();
  if (typeof query.cursor === "string" && query.cursor.length > 200) notFound();
  let data;
  try { data = await portalService.dashboard(session.userId, site.id, view, typeof query.cursor === "string" && query.cursor ? query.cursor : undefined); }
  catch (e) { if (e instanceof AccessError) redirect(paths.login); throw e; }
  const training = site.id === "jobs" ? await onboardingService.navigation(session.userId) : null;
  if (site.id === "jobs" && isGatewayRecordView(view)) {
    return <GatewayRecords view={view} base={paths.gateway} homeHref={paths.home} email={session.email}
      training={Boolean(training?.own)} query={query} data={data}/>;
  }
  const programs = view === "programs", rows = programs ? data.programs.map(p => ({ ...p, title: p.name, dueAt: null })) : data.records;
  const workspaceName = { skillcity: "SKILL CITY WORKSPACE", startup: "STARTUP WORKSPACE", labs: "LABS WORKSPACE", jobs: "CAREER HUB" }[site.id];
  return <main className={`portal-workspace portal-${site.theme}`}><header className="portal-header"><Link className="portal-wordmark" href={paths.home}>{site.id === "jobs" ? <NiceJobsLogo themed /> : site.name}<span>GATEWAY</span></Link><Form action={portalLogoutAction}><HiddenField name="site" value={site.id} /><Button type="submit" color="primary" className="portal-button"><FormPendingLabel>Sign out</FormPendingLabel></Button></Form></header><div className="portal-workspace-inner"><header className="portal-workspace-heading"><p className="portal-kicker">{workspaceName}</p><h1>{view === "overview" ? "Your gateway" : view[0].toUpperCase() + view.slice(1)}</h1><p className="muted">{session.email}</p></header><nav className="portal-workspace-nav" aria-label="Gateway views">{(site.id === "jobs" ? [...views, "opportunities", "my-applications"] : views).map(v => <Link key={v} href={`${paths.gateway}?view=${v}`} aria-current={view === v ? "page" : undefined}>{v[0].toUpperCase() + v.slice(1)}</Link>)}{training?.own && <Link href={`${paths.gateway}?view=my-onboarding`}>My Onboarding</Link>}</nav><section className="portal-records"><h2>{view === "overview" ? "Your available work" : programs ? "Programs" : "Records"}</h2>{!rows.length && <p className="executive-empty">NO DATA</p>}<ul>{rows.map(r => <li key={r.id}><div><strong>{r.title}</strong><span>{r.status.replaceAll("_", " ")}</span></div>{r.dueAt && <time dateTime={r.dueAt.toISOString()}>{r.dueAt.toISOString().slice(0, 10)} UTC</time>}</li>)}</ul>{data.nextCursor && <Link className="portal-button" href={`${paths.gateway}?view=${view}&cursor=${encodeURIComponent(data.nextCursor)}`}>Next page</Link>}</section></div></main>;
}
