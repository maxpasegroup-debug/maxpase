import { Anchor, Link } from "@client/components/ui/navigation";
import { DirectorWorkspaceLink } from "./director-workspace-menu";
import type { ReactNode } from "react";
import { randomUUID } from "node:crypto";
import { ArrowUpRight, ChevronDown, ChevronRight, FileBarChart2, Wallet } from "lucide-react";
import { BriefcaseBusiness, CalendarDays, CircleDollarSign, PlayCircle, LibraryBig, GraduationCap, ClipboardCheck, RefreshCw, Sparkles, UsersRound, UserRoundPen, UserRoundPlus, ListChecks, BadgeCheck, MessagesSquare } from "lucide-react";
import { niceJobsControlHref, niceJobsControlRecordHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { launchOpportunities, type LaunchOpportunityCode } from "@server/services/nicejobs/in-house-opportunity";
import { StatementDownload } from "@server/views/app/nicejobs/statement-download";
import { adminReportCsv, dashboardReportRows } from "@server/services/nicejobs/admin-report";
import { dashboardPeriod } from "@server/services/nicejobs/dashboard-period";
import { ActivityChart, AssignmentGauge } from "./dashboard-overview-charts";
import { DashboardActions } from "./dashboard-actions";
import { DirectorWorkQueue, type WorkQueue } from "./director-work-queue";
import { DashboardCalendar } from "./dashboard-calendar";
import styles from "./director-dashboard.module.css";
import { ArrowRight, Clock3, Layers3 } from "lucide-react";
import { BossSia } from "./boss-sia";
import { DashboardTrends, trendRangeLabel } from "./dashboard-trends";
import { currency, formatMinor } from "@server/services/nicejobs/money";
import { OpportunityComparison } from "./opportunity-comparison";
import { EnquiryFunnel } from "./enquiry-funnel";
import { WorkforceAnalytics } from "./workforce-analytics";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";

type Overview = Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>;
type Entry = { view: string; label: string };
type Group = { key: string; label: string; entries: Entry[] };
type Assistance = { state: "AVAILABLE" | "NOT_CONFIGURED" | "NOT_AUTHORIZED"; siaId: string | null; organizationId: string };
type DashboardMetric = { key: string; label: string; Icon: typeof UsersRound; tone: string; value: string | string[]; note: string; href: string | null };

function MetricReading({ metric }: { metric: DashboardMetric }) {
  const Icon = metric.Icon;
  return <><span className={styles.metricIcon} data-tone={metric.tone}><Icon size={18} strokeWidth={1.7} aria-hidden="true" /></span>
    <span className={styles.metricCopy}><small>{metric.label}</small><strong>{Array.isArray(metric.value)
      ? metric.value.map(amount => <span className={styles.currencyAmount} key={amount}>{amount}</span>)
      : metric.value}</strong><em>{metric.note}</em></span></>;
}

function MetricCards({ metrics, label, featured = false }: { metrics: DashboardMetric[]; label: string; featured?: boolean }) {
  return <div className={featured ? styles.featuredMetrics : styles.snapshotGrid} role="group" aria-label={label}>{metrics.map(metric => {
    const content = <><MetricReading metric={metric}/>
      {featured && metric.href && <ArrowUpRight className={styles.metricArrow} size={15} aria-hidden="true" />}</>;
    return metric.href ? <Link className={styles.metric} key={metric.key} href={metric.href}>{content}</Link>
      : <div className={styles.metric} key={metric.key}>{content}</div>;
  })}</div>;
}

type OpportunityMetric = DashboardMetric & ({ action: string } | { href: null; action?: never });

function OpportunityMetricCards({ metrics, children }: { metrics: OpportunityMetric[]; children: ReactNode }) {
  const summaries = metrics.filter(metric => !metric.href);
  const links = metrics.flatMap(metric => metric.href ? [
    <Link className={styles.opportunityLink} href={metric.href} key={metric.key} prefetch={false}>
      <MetricReading metric={metric}/>
      <span className={styles.metricAction}>{metric.action}<ArrowRight size={16} aria-hidden="true"/></span>
    </Link>,
  ] : []);
  return <div className={styles.opportunityBody} role="group" aria-label="Opportunity metrics">
    {summaries.length > 0 && <div className={styles.opportunitySummary}>
      {summaries.map(metric => <div key={metric.key} className={styles.opportunityStat}><MetricReading metric={metric}/></div>)}
    </div>}
    {links.length > 0 && <div className={styles.opportunityLinks}>{links}</div>}
    {children}
  </div>;
}

const financeQueueLabels = [
  ["incentives", "Incentive earnings"],
  ["adjustments", "Wallet adjustments"],
  ["settlements", "Settlement reviews"],
  ["payouts", "Payouts awaiting verification"],
  ["exceptions", "Failed wallet reconciliations"],
] as const;

function FinanceAttentionCard({ counts, queueHref }: {
  counts: NonNullable<Overview["outcomes"]["financeAttention"]>;
  queueHref: (kind: keyof typeof counts) => string | null;
}) {
  const queues = financeQueueLabels.flatMap(([kind, label]) => {
    const count = counts[kind];
    return count === null ? [] : [{ kind, label, count, href: queueHref(kind) }];
  });
  const numbers = new Intl.NumberFormat("en-IN");
  const pendingQueues = queues.filter(queue => queue.kind !== "exceptions");
  const pending = pendingQueues.reduce((sum, queue) => sum + queue.count, 0);
  const note = [
    pendingQueues.length ? numbers.format(pending) + " pending" : null,
    counts.exceptions === null ? null : numbers.format(counts.exceptions) + " failed",
  ].filter(Boolean).join(" · ");
  return <details className={styles.financeCard} id="financial-operations">
    <summary>
      <span className={styles.metricIcon} data-tone={pending || counts.exceptions ? "gold" : "blue"}><Wallet size={18} aria-hidden="true" /></span>
      <span className={styles.metricCopy}><small>Failed or pending financial operations</small><strong>{numbers.format(pending + (counts.exceptions ?? 0))}</strong><em>{note}</em></span>
      <span className={styles.queueAction}><span className={styles.showQueues}>Show queues</span><span className={styles.hideQueues}>Hide queues</span><ChevronDown size={16} aria-hidden="true" /></span>
    </summary>
    <ul aria-label="Finance queues">{queues.map(queue => <li key={queue.kind}>{queue.href
      ? <Link href={queue.href} prefetch={false}><span>{queue.label}</span><b>{numbers.format(queue.count)}</b><ChevronRight size={14} aria-hidden="true" /></Link>
      : <span><span>{queue.label}</span><b>{numbers.format(queue.count)}</b></span>}</li>)}</ul>
  </details>;
}

const shortcuts = [
  { view: "registration-review", label: "Review registrations", Icon: UserRoundPen, detail: "Applications and policy acceptance" },
  { view: "admissions", label: "Verify admissions", Icon: ClipboardCheck, detail: "Referral and payment evidence" },
  { view: "registered-participants", label: "Find a participant", Icon: UsersRound, detail: "Profiles and registration records" },
  { view: "templates", label: "Manage job templates", Icon: BriefcaseBusiness, detail: "Draft and publish opportunities" },
  { view: "content-management", label: "Manage content", Icon: LibraryBig, detail: "Learning materials and resources" },
  { view: "training-management", label: "Manage training", Icon: GraduationCap, detail: "Lessons and readiness" },
  { view: "intro-video", label: "Edit introduction media", Icon: PlayCircle, detail: "Welcome recordings" },
  { view: "applications", label: "Review applications and offers", Icon: ClipboardCheck, detail: "Recruitment decisions" },
  { view: "finance-policies", label: "Review incentive rules", Icon: Wallet, detail: "Policies and published versions" },
] as const;

function displayCount(data: Overview, key: string, availableNote?: string) {
  const metric = data.metrics.find(item => item.key === key);
  if (!metric) return { value: "—", note: "Not available" };
  if (metric.state !== "AVAILABLE" || metric.value === null) return { value: "—", note: metric.state === "NOT_AUTHORIZED" ? "Not available for this role" : "Not configured" };
  return { value: new Intl.NumberFormat("en-IN").format(metric.value), note: availableNote ?? (metric.value === 1 ? "record" : "records") };
}

function displayIncentives(data: Overview) {
  const rows = data.incentiveTotals;
  if (rows === null) return { value: "—", note: "Not available for this role" };
  if (!rows.length) return { value: "—", note: "No posted incentives this month" };
  if (rows.length !== 1) return { value: `${rows.length} currencies`, note: "Open earnings for details" };
  const row = rows[0];
  const minor = row._sum.amountMinor;
  if (minor === null) return { value: "—", note: "No posted incentives this month" };
  const digits = new Intl.NumberFormat("en-IN", { style: "currency", currency: row.currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const scaled = Number(minor) / 10 ** digits;
  if (!Number.isFinite(scaled) || !Number.isSafeInteger(Number(minor))) return { value: "View earnings", note: "Amount exceeds the summary range" };
  return { value: new Intl.NumberFormat("en-IN", { style: "currency", currency: row.currency, maximumFractionDigits: digits }).format(scaled), note: "Posted this month" };
}

function humanAction(action: string) {
  const label = action.replace(/^nicejobs\./, "").replace(/[._]+/g, " ").trim();
  return label ? label[0].toUpperCase() + label.slice(1) : "Workspace updated";
}

function dashboardMoney(amount: bigint | string, code: string) {
  const parsed = currency.safeParse(code);
  return parsed.success ? formatMinor(amount, parsed.data) : code + " " + amount + " minor units";
}

export { DirectorWorkspaceShell } from "./director-workspace-shell";

export function DirectorDashboard({ groups, base, query, data, incompleteProfileCount = null, registrationReviews, assistance, realm, division }: { groups: Group[]; base: string; query: Record<string, string | string[] | undefined>; data: Overview; incompleteProfileCount?: number | null; registrationReviews?: { pending: number; underReview: number } | null; assistance: Assistance; realm: string; division: string }) {
  const hasView = (view: string) => groups.some(group => group.entries.some(entry => entry.view === view));
  const actionHref = (view: string) => {
    const target = new URL(niceJobsControlHref(base, view, query), "https://nicejobs.local");
    if (view === "content-management") target.searchParams.set("kind", "RESOURCE");
    return target.pathname + target.search;
  };
  const { registration, activeParticipants, onboardingCompletions, enquiriesGenerated, approvedPayouts, financeAttention, incentiveLiabilities, pending, eligible, admissionTrend } = data.outcomes;
  const analytics = data.outcomes.analytics;
  const additionalRange = analytics.mission || analytics.liability ? analytics : null;
  const trendRange = registration ?? admissionTrend ?? additionalRange;
  const opportunityName = launchOpportunities.find(option => option.code === data.opportunity)?.name ?? "All opportunities";
  const overviewHref = actionHref("office-admin");
  const hasFilter = query.registrationFrom !== undefined || query.registrationTo !== undefined;
  function dashboardHref(opportunity: LaunchOpportunityCode | undefined, keepDates = true) {
    const target = new URL(overviewHref, "https://nicejobs.local");
    if (keepDates && trendRange && hasFilter && !trendRange.error) {
      target.searchParams.set("registrationFrom", trendRange.from);
      target.searchParams.set("registrationTo", trendRange.to);
    }
    if (opportunity) target.searchParams.set("opportunity", opportunity);
    return target.pathname + target.search;
  }
  const numbers = new Intl.NumberFormat("en-IN");
  const cardHref = (view: string) => hasView(view) ? actionHref(view) : null;
  const directoryHref = cardHref("registered-participants");
  const metrics = [
    ...(registration ? [
      { key: "registered", label: "Total registered participants", Icon: UsersRound, tone: "blue", value: numbers.format(registration.total), note: "Career Hub self-registrations", href: directoryHref },
      { key: "newRegistrations", label: registration.isMonthToDate ? "New registrations this month" : "New registrations in range", Icon: UserRoundPlus, tone: "mint", value: numbers.format(registration.selectedCount), note: registration.isMonthToDate ? "Month to date · UTC" : trendRangeLabel(registration.from, registration.to) + " · UTC", href: null },
    ] : []),
    ...(incompleteProfileCount !== null && directoryHref ? [{
      key: "incompleteProfiles", label: "Incomplete profiles", Icon: UserRoundPen, tone: "gold",
      value: numbers.format(incompleteProfileCount), note: "Awaiting About You submission", href: directoryHref + "&setup=incomplete",
    }] : []),
    { key: "opportunities", label: "Active opportunities", Icon: BriefcaseBusiness, tone: "violet", ...displayCount(data, "opportunities", "Published launch opportunities"), href: cardHref("published") },
    { key: "inTraining", label: "In training", Icon: GraduationCap, tone: "gold", ...displayCount(data, "inTraining"), href: cardHref("onboarding") },
    { key: "incentives", label: "Posted incentives this month", Icon: CircleDollarSign, tone: "mint", ...displayIncentives(data), href: cardHref("finance-incentives") },
  ];
  const workers = data.metrics.find(metric => metric.key === "workers" && metric.state === "AVAILABLE");
  function filteredCardHref(view: string, filters: Record<string, string>) {
    if (!hasView(view)) return null;
    const params = new URLSearchParams(filters);
    if (data.opportunity) params.set("opportunity", data.opportunity);
    return actionHref(view) + "&" + params;
  }
  function financeQueueHref(kind: keyof NonNullable<typeof financeAttention>) {
    return filteredCardHref("finance-" + kind, { financeAttention: kind === "exceptions" ? "failed" : "pending" });
  }
  const opportunityMetrics: OpportunityMetric[] = [
    ...(activeParticipants === null ? [] : [{ key: "activeParticipants", label: "Active participants", Icon: UsersRound, tone: "mint",
      value: numbers.format(activeParticipants), note: "Each person counts once", href: null }]),
    ...(onboardingCompletions === null ? [] : [{ key: "onboardingCompletions", label: "Onboarding completions", Icon: GraduationCap, tone: "violet",
      value: numbers.format(onboardingCompletions), note: "Approved enrollments · All dates", href: null }]),
    ...(workers ? [{ key: "workers", label: "Opportunity assignments", Icon: UsersRound, tone: "blue", ...displayCount(data, "workers"),
      action: "View assignments", href: workers.href && hasView("active-workforce") ? niceJobsControlRecordHref(base, workers.href, data.companyId) : null }] : []),
    ...data.outcomes.comparison.flatMap(({ code, name, role, activePeople }) => {
      if (activePeople === null || (data.opportunity && code !== data.opportunity)) return [];
      return [{ key: code, label: `Active ${role}s`, Icon: BadgeCheck, tone: "mint", value: numbers.format(activePeople),
        note: name + " · Unique people", href: null }];
    }),
    ...(enquiriesGenerated === null ? [] : [{ key: "enquiries", label: "Enquiries generated", Icon: MessagesSquare, tone: "blue", value: numbers.format(enquiriesGenerated),
      note: "Participant-created leads · All dates", action: "View enquiries", href: filteredCardHref("lead-pool", { enquiriesAt: data.asOf.toISOString() }) }]),
    ...(incentiveLiabilities === null ? [] : [{ key: "incentiveLiabilities", label: "Cumulative incentive liabilities", Icon: Wallet, tone: "violet",
      value: incentiveLiabilities.length ? incentiveLiabilities.map(row => dashboardMoney(row.amountMinor, row.currency)) : "0",
      note: !incentiveLiabilities.length ? "No posted wallet entries"
        : incentiveLiabilities.every(row => row.amountMinor === "0") ? "No outstanding balance" : "Posted incentives still owed",
      action: "View wallets", href: filteredCardHref("finance-wallets", { incentiveLiabilities: "1" }) }]),
    ...(approvedPayouts === null ? [] : [{ key: "approvedPayouts", label: "Approved payouts", Icon: CircleDollarSign, tone: "mint",
      value: numbers.format(approvedPayouts.reduce((sum, row) => sum + row._count._all, 0)),
      note: approvedPayouts.map(row => {
        const amount = row._sum.amountMinor;
        if (amount === null) return row.currency + " total unavailable";
        return dashboardMoney(amount, row.currency);
      }).join(" · ") || "No approved payout requests", action: "View payouts", href: filteredCardHref("finance-payouts", { approvedPayoutsAt: data.asOf.toISOString() }) }]),
    ...(pending === null ? [] : [{ key: "pendingAdmissions", label: "Admissions pending verification", Icon: ListChecks, tone: "gold", value: numbers.format(pending), note: "Currently awaiting review", action: "Review admissions", href: filteredCardHref("admissions", { status: "PENDING_VERIFICATION", admissionQueue: "pending" }) }]),
    ...(eligible === null ? [] : [{ key: "eligibleAdmissions", label: "Verified eligible admissions", Icon: BadgeCheck, tone: "violet", value: numbers.format(eligible), note: "Currently eligible · All dates", action: "View admissions trend", href: admissionTrend ? "#verified-admissions-trend" : null }]),
  ];
  const reportPeriod = dashboardPeriod({ from: query.registrationFrom, to: query.registrationTo }, data.asOf);
  const reportHref = new URL(actionHref("admin-reports"), "https://nicejobs.local");
  if (hasFilter && !reportPeriod.error) {
    reportHref.searchParams.set("registrationFrom", reportPeriod.from);
    reportHref.searchParams.set("registrationTo", reportPeriod.to);
  }
  if (data.opportunity) reportHref.searchParams.set("opportunity", data.opportunity);
  const headlineKeys = ["registered", "activeParticipants", "opportunities", "pendingAdmissions"];
  const allMetrics = [...metrics, ...opportunityMetrics];
  const featured = headlineKeys.flatMap(key => {
    const metric = allMetrics.find(item => item.key === key && item.value !== "—");
    return metric ? [metric] : [];
  });
  const featuredKeys = new Set(featured.map(metric => metric.key));
  const remaining = metrics.filter(metric => !featuredKeys.has(metric.key));
  const opportunityDetails = opportunityMetrics.filter(metric => !featuredKeys.has(metric.key));
  const active = data.metrics.find(metric => metric.key === "active" && metric.state === "AVAILABLE");
  const assigned = workers?.value, activeAssignments = active?.value;
  const hasAssignments = assigned != null && activeAssignments != null && activeAssignments <= assigned;
  const activityChart = registration ? <ActivityChart title="Weekly registrations" scope="Last 6 weeks · Career Hub" measure="registrations" weekly buckets={registration.recentWeeks}/>
    : admissionTrend ? <ActivityChart title="Verified admissions" scope={trendRangeLabel(admissionTrend.from, admissionTrend.to) + " · " + opportunityName} measure="eligible admissions" buckets={admissionTrend.buckets}/>
    : analytics.mission ? <ActivityChart title="Mission completions" scope={trendRangeLabel(analytics.from, analytics.to) + " · " + opportunityName} measure="mission completions" buckets={analytics.mission.buckets.map(b => ({ ...b, count: b.completions }))}/>
    : null;
  const funnel = data.outcomes.enquiryFunnel ? <EnquiryFunnel funnel={data.outcomes.enquiryFunnel} opportunityName={opportunityName} /> : null;
  const calendar = trendRange ? <DashboardCalendar key={trendRange.from + trendRange.to} from={trendRange.from} to={trendRange.to} today={data.asOf.toISOString().slice(0, 10)} reportHref={dashboardHref(data.opportunity, false)} /> : null;
  const secondary = hasAssignments ? <AssignmentGauge active={activeAssignments} total={assigned} opportunity={opportunityName}/> : funnel;
  function recordHref(href: string) {
    const view = new URL(href, "https://nicejobs.local").searchParams.get("view");
    return view && hasView(niceJobsSidebarView(view)) ? niceJobsControlRecordHref(base, href, data.companyId) : null;
  }
  const queues: WorkQueue[] = [];
  const reviewSources = [data.managerQueue.applications, data.managerQueue.offers, data.managerQueue.training];
  const registrations = hasView("registration-review") && registrationReviews ? [
    { count: registrationReviews.pending, title: "Registrations awaiting review", status: "PENDING" },
    { count: registrationReviews.underReview, title: "Registrations under review", status: "UNDER_REVIEW" },
  ].filter(item => item.count > 0).map(item => ({ id: "registration-" + item.status, title: item.title,
    detail: numbers.format(item.count) + (item.count === 1 ? " application" : " applications") + " · Career Hub",
    href: actionHref("registration-review") + "&status=" + item.status })) : [];
  if (registrationReviews || reviewSources.some(source => source !== null) || data.appeals.length || pending !== null) {
    queues.push({ key: "reviews", label: "Reviews", empty: "No reviews waiting", items: [
      ...registrations,
      ...(pending && pending > 0 ? [{ id: "pending-admissions", title: "Admissions awaiting verification",
        detail: numbers.format(pending) + (pending === 1 ? " admission" : " admissions") + " · " + opportunityName,
        href: filteredCardHref("admissions", { status: "PENDING_VERIFICATION", admissionQueue: "pending" }) }] : []),
      ...data.appeals.map(item => ({ id: "appeal-" + item.reference, title: item.title, detail: "Appeal · " + (item.applicationId ?? item.reference),
        href: hasView("applications") ? actionHref("applications") + "&reference=" + encodeURIComponent(item.reference) : null })),
      ...reviewSources.flatMap((source, index) => (source ?? []).map(item => ({ id: index + "-" + item.id, title: item.title,
        detail: item.detail, href: recordHref(item.href) }))),
    ] });
  }
  if (data.items.length || data.managerQueue.missedTasks !== null || data.managerQueue.help !== null) {
    queues.push({ key: "attention", label: "Needs attention", empty: "No items need attention", items: data.items.map(item => ({
      id: item.kind + item.id, title: item.title, detail: item.detail, due: item.dueAt?.toISOString(), href: recordHref(item.href),
    })) });
  }
  if (data.upcomingTasks !== null) {
    queues.push({ key: "scheduled", label: "Next 7 days", empty: "No tasks due in the next seven days", items: data.upcomingTasks.map(task => ({
      id: task.id, title: task.title, detail: "Scheduled task", due: task.dueDate?.toISOString(),
      href: task.niceJobsAssignmentId && hasView("active-workforce")
        ? actionHref("worker-detail") + "&assignmentId=" + encodeURIComponent(task.niceJobsAssignmentId) : null,
    })) });
  }
  const destinations = shortcuts.filter(item => hasView(item.view));
  const today = data.asOf.toISOString().slice(0, 10);
  const updated = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" }).format(data.asOf);
  return <section className={styles.dashboard} aria-labelledby="executive-dashboard-title">
    <header className={styles.pageHeader}>
      <div>
        <p className={styles.dateline}><CalendarDays size={15} aria-hidden="true"/><time dateTime={today}>{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(data.asOf)}</time></p>
        <h1 id="executive-dashboard-title">Operations overview</h1>
        <p className={styles.scopeLine}>{division} · Updated {updated} UTC</p>
      </div>
      <div className={styles.pageActions}>
        <Anchor className={styles.refresh} href={dashboardHref(data.opportunity)} title="Refresh dashboard" aria-label="Refresh dashboard"><RefreshCw size={16} aria-hidden="true"/></Anchor>
        <StatementDownload filename={"nicejobs-dashboard-" + reportPeriod.from + "-" + reportPeriod.to + ".csv"}
          rows={adminReportCsv(data, dashboardReportRows(data, true), reportPeriod, data.opportunity)} label="Export CSV" />
        {hasView("admin-reports") && <Link className={styles.reportButton} prefetch={false} href={reportHref.pathname + reportHref.search}><FileBarChart2 size={16} aria-hidden="true"/>Open reports</Link>}
      </div>
    </header>
    {featured.length > 0 && <MetricCards metrics={featured} label="Dashboard highlights" featured/>}
    {(queues.length > 0 || destinations.length > 0) && <div className={styles.workboard} data-paired={Boolean(queues.length && destinations.length)}>
      <DirectorWorkQueue queues={queues} fullHref={cardHref("workforce-command")}/>
      {destinations.length > 0 && <section className={styles.panel}><header className={styles.panelHeading}><h2>Quick links</h2>
        {destinations.length > 4 && <DashboardActions>{destinations.slice(4).map(({ view, label, Icon }) =>
          <DirectorWorkspaceLink key={view} entry={{view, href:actionHref(view)}}><Icon size={16} aria-hidden="true"/>{label}</DirectorWorkspaceLink>)}</DashboardActions>}</header>
        <nav className={styles.workspaceTiles} aria-label="Workspace shortcuts">{destinations.slice(0, 4).map(({ view, label, detail, Icon }) =>
          <DirectorWorkspaceLink key={view} entry={{view, href:actionHref(view)}}>
            <span className={styles.tileIcon}><Icon size={18} aria-hidden="true"/></span>
            <span><strong>{label}</strong><small>{detail}</small></span><ChevronRight size={15} aria-hidden="true"/>
          </DirectorWorkspaceLink>)}</nav>
      </section>}
    </div>}
    {(activityChart || secondary) && <div className={styles.overviewGrid} data-paired={Boolean(secondary && activityChart)}>
      {activityChart}{secondary}
    </div>}
    <details className={styles.analyticsDisclosure} open={hasFilter || Boolean(data.opportunity) || undefined}>
      <summary><FileBarChart2 size={19} aria-hidden="true"/><span>Detailed analytics</span><ChevronDown size={17} aria-hidden="true"/></summary>
      <div className={styles.analyticsBody}>
    {calendar && <details className={styles.calendarDisclosure}><summary><CalendarDays size={17} aria-hidden="true"/>Browse reporting dates<ChevronDown size={16} aria-hidden="true"/></summary>{calendar}</details>}
    {trendRange && <DashboardTrends registration={registration} admissions={admissionTrend} additionalRange={additionalRange} today={today} base={base}
      resetHref={dashboardHref(data.opportunity, false)} opportunity={data.opportunity} hasFilter={hasFilter} companyId={data.companyId} divisionId={data.divisionId}
      opportunityName={opportunityName} />}
    <div className={styles.snapshotRow}>
      <section className={styles.panel} aria-labelledby="snapshot-title">
        <header className={styles.panelHeading}><h2 id="snapshot-title">Performance snapshot</h2>
          <span className={styles.updated}><Clock3 size={13} aria-hidden="true" />Updated <time dateTime={data.asOf.toISOString()}>{updated} UTC</time></span></header>
        <MetricCards metrics={remaining} label="Performance snapshot" />
      </section>
    </div>
    {(opportunityMetrics.length > 0 || financeAttention) && <section className={styles.panel} id="opportunity-metrics" aria-labelledby="opportunity-metrics-title">
      <header className={styles.panelHeading}><h2 id="opportunity-metrics-title">Opportunity metrics</h2>
        <nav className={styles.partnerFilter} aria-label="Filter by opportunity">
          {[{ code: undefined, name: "All opportunities" }, ...launchOpportunities].map(option =>
            <Link key={option.code ?? "all"} href={dashboardHref(option.code) + "#opportunity-metrics"} aria-current={data.opportunity === option.code ? "page" : undefined}
              prefetch={false}>{option.name}</Link>)}
        </nav>
      </header>
      <OpportunityMetricCards metrics={opportunityDetails.length ? opportunityDetails : opportunityMetrics}>
        {financeAttention && <FinanceAttentionCard counts={financeAttention} queueHref={financeQueueHref} />}
      </OpportunityMetricCards>
    </section>}
    {hasAssignments && funnel}
    <WorkforceAnalytics data={data.outcomes.analytics} opportunity={opportunityName} />
    <OpportunityComparison partners={data.outcomes.comparison} partnerHref={dashboardHref} />
      </div>
    </details>
    {data.activity && <section className={styles.panel}><header className={styles.panelHeading}><h2>Recent activity</h2>{hasView("admin-audit") && <Link href={actionHref("admin-audit")}>View history <ArrowRight size={14} aria-hidden="true"/></Link>}</header>
      {data.activity.length ? <ul className={styles.activityList}>{data.activity.map(item =>
        <li key={item.id}><span className={styles.activityIcon}><Layers3 size={15} aria-hidden="true"/></span><span className={styles.listCopy}><strong>{humanAction(item.action)}</strong><small>{item.entityType}</small></span>
          <time dateTime={item.createdAt.toISOString()}>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(item.createdAt)} UTC</time></li>)}</ul>
        : <p className={styles.empty}>No recent activity in this workspace.</p>}
    </section>}
    {assistance.state === "AVAILABLE" && <section className={styles.assistance} aria-label="NICEJOBS AI assistance"><Sparkles size={18} aria-hidden="true" />
      <div><strong>AI operations support</strong><p>Review your authorized operations data.</p></div>
      <BossSia realm={realm} base={base} companyId={data.companyId} divisionId={data.divisionId} requestKey={randomUUID()} />
    </section>}
  </section>;
}
