import { Anchor, Link } from "@client/components/ui/navigation";
import { randomUUID } from "node:crypto";
import { ChevronDown, ChevronRight, Wallet } from "lucide-react";
import { BriefcaseBusiness, CalendarDays, CircleDollarSign, LibraryBig, GraduationCap, PlayCircle, ClipboardCheck, RefreshCw, Sparkles, UsersRound, UserRoundPlus, ListChecks, BadgeCheck, MessagesSquare } from "lucide-react";
import { niceJobsControlHref, niceJobsControlRecordHref } from "@client/lib/nicejobs-control-navigation";
import { launchOpportunities, type LaunchOpportunityCode } from "@server/services/nicejobs/in-house-opportunity";
import { StatementDownload } from "@server/views/app/nicejobs/statement-download";
import { adminReportCsv, dashboardReportRows } from "@server/services/nicejobs/admin-report";
import { dashboardPeriod } from "@server/services/nicejobs/dashboard-period";
import { ActivityBars, AssignmentGauge } from "./dashboard-overview-charts";
import { DashboardActions } from "./dashboard-actions";
import { DashboardCalendar } from "./dashboard-calendar";
import styles from "./director-dashboard.module.css";
import { Activity, ArrowDownRight, ArrowRight, Clock3, Layers3 } from "lucide-react";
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

function MetricCards({ metrics, label, compact = false, featured = false, children }: { metrics: DashboardMetric[]; label: string; compact?: boolean; featured?: boolean; children?: React.ReactNode }) {
  return <div className={featured ? styles.featuredMetrics : compact ? styles.metricGrid : styles.snapshotGrid} role="group" aria-label={label}>{metrics.map(metric => {
    const Icon = metric.Icon;
    const content = <><span className={styles.metricIcon} data-tone={metric.tone}><Icon size={featured ? 23 : 18} strokeWidth={1.7} aria-hidden="true" /></span>
      <span className={styles.metricCopy}><small>{metric.label}</small><strong>{Array.isArray(metric.value)
        ? metric.value.map(amount => <span className={styles.currencyAmount} key={amount}>{amount}</span>)
        : metric.value}</strong><em>{metric.note}</em></span></>;
    return metric.href ? <Link className={styles.metric} key={metric.key} href={metric.href}>{content}</Link>
      : <div className={styles.metric} key={metric.key}>{content}</div>;
  })}{children}</div>;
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
    <summary className={styles.metric}>
      <span className={styles.metricIcon} data-tone={pending || counts.exceptions ? "gold" : "blue"}><Wallet size={18} aria-hidden="true" /></span>
      <span className={styles.metricCopy}><small>Failed or pending financial operations</small><strong>{numbers.format(pending + (counts.exceptions ?? 0))}</strong><em>{note}</em></span>
      <ChevronDown className={styles.financeChevron} size={15} aria-hidden="true" />
    </summary>
    <ul aria-label="Finance queues">{queues.map(queue => <li key={queue.kind}>{queue.href
      ? <Link href={queue.href} prefetch={false}><span>{queue.label}</span><b>{numbers.format(queue.count)}</b><ChevronRight size={14} aria-hidden="true" /></Link>
      : <span><span>{queue.label}</span><b>{numbers.format(queue.count)}</b></span>}</li>)}</ul>
  </details>;
}

const quickActions = [
  { label: "Admission verification", view: "admissions", Icon: ClipboardCheck, tone: "teal" },
  { label: "Introduction media", view: "intro-video", Icon: PlayCircle, tone: "violet" },
  { label: "Job templates", view: "templates", Icon: BriefcaseBusiness, tone: "blue" },
  { label: "Applications and offers", view: "applications", Icon: ClipboardCheck, tone: "teal" },
  { label: "Training management", view: "training-management", Icon: CalendarDays, tone: "green" },
  { label: "Content library", view: "content-management", Icon: LibraryBig, tone: "pink" },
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

export function DirectorDashboard({ groups, base, query, data, assistance, realm, division }: { groups: Group[]; base: string; query: Record<string, string | string[] | undefined>; data: Overview; assistance: Assistance; realm: string; division: string }) {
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
  const metrics = [
    ...(registration ? [
      { key: "registered", label: "Total registered participants", Icon: UsersRound, tone: "blue", value: numbers.format(registration.total), note: "Career Hub self-registrations", href: hasView("registered-participants") ? actionHref("registered-participants") : null },
      { key: "newRegistrations", label: registration.isMonthToDate ? "New registrations this month" : "New registrations in range", Icon: UserRoundPlus, tone: "mint", value: numbers.format(registration.selectedCount), note: registration.isMonthToDate ? "Month to date · UTC" : trendRangeLabel(registration.from, registration.to) + " · UTC", href: null },
    ] : []),
    { key: "opportunities", label: "Active opportunities", Icon: BriefcaseBusiness, tone: "violet", ...displayCount(data, "opportunities", "Published launch opportunities"), href: cardHref("published") },
    { key: "inTraining", label: "In training", Icon: GraduationCap, tone: "gold", ...displayCount(data, "inTraining"), href: cardHref("training-management") },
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
  const opportunityMetrics = [
    ...(activeParticipants === null ? [] : [{ key: "activeParticipants", label: "Active participants", Icon: UsersRound, tone: "mint",
      value: numbers.format(activeParticipants), note: "Each person counts once", href: null }]),
    ...(onboardingCompletions === null ? [] : [{ key: "onboardingCompletions", label: "Onboarding completions", Icon: GraduationCap, tone: "violet",
      value: numbers.format(onboardingCompletions), note: "Approved enrollments · All dates", href: null }]),
    ...(workers ? [{ key: "workers", label: "Opportunity assignments", Icon: UsersRound, tone: "blue", ...displayCount(data, "workers"),
      href: workers.href && hasView("active-workforce") ? niceJobsControlRecordHref(base, workers.href, data.companyId) : null }] : []),
    ...data.outcomes.comparison.flatMap(({ code, name, role, activePeople }) => {
      if (activePeople === null || (data.opportunity && code !== data.opportunity)) return [];
      return [{ key: code, label: `Active ${role}s`, Icon: BadgeCheck, tone: "mint", value: numbers.format(activePeople),
        note: name + " · Unique people", href: null }];
    }),
    ...(enquiriesGenerated === null ? [] : [{ key: "enquiries", label: "Enquiries generated", Icon: MessagesSquare, tone: "blue", value: numbers.format(enquiriesGenerated),
      note: "Participant-created leads · All dates", href: filteredCardHref("lead-pool", { enquiriesAt: data.asOf.toISOString() }) }]),
    ...(incentiveLiabilities === null ? [] : [{ key: "incentiveLiabilities", label: "Cumulative incentive liabilities", Icon: Wallet, tone: "violet",
      value: incentiveLiabilities.length ? incentiveLiabilities.map(row => dashboardMoney(row.amountMinor, row.currency)) : "0",
      note: !incentiveLiabilities.length ? "No posted wallet entries"
        : incentiveLiabilities.every(row => row.amountMinor === "0") ? "No outstanding balance" : "Posted incentives still owed",
      href: filteredCardHref("finance-wallets", { incentiveLiabilities: "1" }) }]),
    ...(approvedPayouts === null ? [] : [{ key: "approvedPayouts", label: "Approved payouts", Icon: CircleDollarSign, tone: "mint",
      value: numbers.format(approvedPayouts.reduce((sum, row) => sum + row._count._all, 0)),
      note: approvedPayouts.map(row => {
        const amount = row._sum.amountMinor;
        if (amount === null) return row.currency + " total unavailable";
        return dashboardMoney(amount, row.currency);
      }).join(" · ") || "No approved payout requests", href: filteredCardHref("finance-payouts", { approvedPayoutsAt: data.asOf.toISOString() }) }]),
    ...(pending === null ? [] : [{ key: "pendingAdmissions", label: "Admissions pending verification", Icon: ListChecks, tone: "gold", value: numbers.format(pending), note: "Currently awaiting review", href: filteredCardHref("admissions", { status: "PENDING_VERIFICATION", admissionQueue: "pending" }) }]),
    ...(eligible === null ? [] : [{ key: "eligibleAdmissions", label: "Verified eligible admissions", Icon: BadgeCheck, tone: "violet", value: numbers.format(eligible), note: "Currently eligible · All dates", href: "#verified-admissions-trend" }]),
  ];
  const reportPeriod = dashboardPeriod({ from: query.registrationFrom, to: query.registrationTo }, data.asOf);
  const reportHref = new URL(actionHref("admin-reports"), "https://nicejobs.local");
  if (hasFilter && !reportPeriod.error) {
    reportHref.searchParams.set("registrationFrom", reportPeriod.from);
    reportHref.searchParams.set("registrationTo", reportPeriod.to);
  }
  if (data.opportunity) reportHref.searchParams.set("opportunity", data.opportunity);
  const featured = [metrics.find(metric => metric.key === "registered"), metrics.find(metric => metric.key === "opportunities")]
    .filter((metric): metric is typeof metrics[number] => Boolean(metric && metric.value !== "—"));
  const remaining = metrics.filter(metric => !featured.includes(metric));
  const active = data.metrics.find(metric => metric.key === "active" && metric.state === "AVAILABLE");
  const assigned = workers?.value, activeAssignments = active?.value;
  const hasAssignments = assigned != null && activeAssignments != null && activeAssignments <= assigned;
  const bars = registration ? <ActivityBars title="Weekly registrations" scope="Last 6 weeks · Career Hub" measure="registrations" buckets={registration.recentWeeks}/>
    : admissionTrend ? <ActivityBars title="Verified admissions" scope={trendRangeLabel(admissionTrend.from, admissionTrend.to) + " · " + opportunityName} measure="eligible admissions" buckets={admissionTrend.buckets}/>
    : analytics.mission ? <ActivityBars title="Mission completions" scope={trendRangeLabel(analytics.from, analytics.to) + " · " + opportunityName} measure="mission completions" buckets={analytics.mission.buckets.map(b => ({ ...b, count: b.completions }))}/>
    : null;
  const funnel = data.outcomes.enquiryFunnel ? <EnquiryFunnel funnel={data.outcomes.enquiryFunnel} opportunityName={opportunityName} /> : null;
  const calendar = trendRange ? <DashboardCalendar key={trendRange.from + trendRange.to} from={trendRange.from} to={trendRange.to} today={data.asOf.toISOString().slice(0, 10)} reportHref={dashboardHref(data.opportunity, false)} /> : null;
  const calendarInSnapshot = Boolean(calendar && (hasAssignments || funnel));
  const secondary = hasAssignments ? <AssignmentGauge active={activeAssignments} total={assigned} opportunity={opportunityName}/> : funnel ?? calendar;
  const actions = quickActions.filter(action => hasView(action.view));
  const today = data.asOf.toISOString().slice(0, 10);
  const updated = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" }).format(data.asOf);
  return <section className={styles.dashboard}>
    <header className={styles.pageHeader}>
      <div><h1>Executive dashboard</h1><p>{division}<span aria-hidden="true"> · </span><time dateTime={today}>
        {new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(data.asOf)}</time></p></div>
      <div className={styles.pageActions}>
        {hasView("admin-reports") && <Link className={styles.refresh} prefetch={false} href={reportHref.pathname + reportHref.search}>Reports</Link>}
        <StatementDownload filename={"nicejobs-dashboard-" + reportPeriod.from + "-" + reportPeriod.to + ".csv"}
          rows={adminReportCsv(data, dashboardReportRows(data, true), reportPeriod, data.opportunity)} label="Export CSV" />
        <Anchor className={styles.refresh} href={dashboardHref(data.opportunity)}><RefreshCw size={14} aria-hidden="true" /> Refresh</Anchor>
        {actions.length > 0 && <DashboardActions>{actions.map(action => {
          const Icon = action.Icon;
          return <Link key={action.view} href={actionHref(action.view)}><Icon size={16} aria-hidden="true" />{action.label}</Link>;
        })}</DashboardActions>}
      </div>
    </header>
    {(featured.length > 0 || bars || secondary) && <div className={styles.overviewGrid} data-paired={Boolean(secondary && (featured.length || bars))}>
      {(featured.length > 0 || bars) && <div className={styles.overviewPrimary}>
        {featured.length > 0 && <MetricCards metrics={featured} label="Dashboard highlights" featured/>}
        {bars}
      </div>}
      {secondary}
    </div>}
    {trendRange && <DashboardTrends registration={registration} admissions={admissionTrend} additionalRange={additionalRange} today={today} base={base}
      resetHref={dashboardHref(data.opportunity, false)} opportunity={data.opportunity} hasFilter={hasFilter} companyId={data.companyId} divisionId={data.divisionId}
      opportunityName={opportunityName} />}
    <div className={styles.snapshotRow} data-paired={calendarInSnapshot}>
      <section className={styles.panel} aria-labelledby="snapshot-title">
        <header className={styles.panelHeading}><h2 id="snapshot-title">Performance snapshot</h2>
          <span className={styles.updated}><Clock3 size={13} aria-hidden="true" />Updated <time dateTime={data.asOf.toISOString()}>{updated} UTC</time></span></header>
        <MetricCards metrics={remaining} label="Performance snapshot" />
      </section>
      {calendarInSnapshot && calendar}
    </div>
    {(opportunityMetrics.length > 0 || financeAttention) && <section className={styles.panel} id="opportunity-metrics" aria-labelledby="opportunity-metrics-title">
      <header className={styles.panelHeading}><h2 id="opportunity-metrics-title">Opportunity metrics</h2>
        <nav className={styles.partnerFilter} aria-label="Filter by opportunity">
          {[{ code: undefined, name: "All opportunities" }, ...launchOpportunities].map(option =>
            <Link key={option.code ?? "all"} href={dashboardHref(option.code) + "#opportunity-metrics"} aria-current={data.opportunity === option.code ? "page" : undefined}
              prefetch={false}>{option.name}</Link>)}
        </nav>
      </header>
      <MetricCards metrics={opportunityMetrics} label="Opportunity metrics" compact>
        {financeAttention && <FinanceAttentionCard counts={financeAttention} queueHref={financeQueueHref} />}
      </MetricCards>
    </section>}
    {hasAssignments && funnel}
    <WorkforceAnalytics data={data.outcomes.analytics} opportunity={opportunityName} />
    <OpportunityComparison partners={data.outcomes.comparison} partnerHref={dashboardHref} />
    {data.appeals.length > 0 && <section className={styles.panel}>
      <header className={styles.panelHeading}><h2>Appeals awaiting your review</h2></header><ul className={styles.activityList}>{data.appeals.map(appeal =>
        <li key={appeal.reference}><Link href={actionHref("applications") + "&reference=" + encodeURIComponent(appeal.reference)}>{appeal.title} · {appeal.applicationId ?? appeal.reference}</Link></li>)}</ul>
    </section>}
    <div className={styles.bottomGrid}>
      <section className={styles.panel}><header className={styles.panelHeading}><h2><Activity size={17} aria-hidden="true" /> Recent activity</h2>{hasView("admin-audit") && <Link href={actionHref("admin-audit")}>View all <ArrowRight size={14} /></Link>}</header>
        {!data.activity ? <p className={styles.empty}>Activity history is unavailable for this role.</p> : data.activity.length ? <ul className={styles.activityList}>{data.activity.map(item =>
          <li key={item.id}><span className={styles.activityIcon}><Layers3 size={16} aria-hidden="true" /></span><span className={styles.listCopy}><strong>{humanAction(item.action)}</strong><small>{item.entityType}</small></span>
          <time dateTime={item.createdAt.toISOString()}>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(item.createdAt)} UTC</time></li>)}</ul> : <p className={styles.empty}>No recent NiceJobs activity.</p>}
      </section>
      <section className={styles.panel}><header className={styles.panelHeading}><h2><CalendarDays size={17} aria-hidden="true" /> Upcoming tasks</h2>{hasView("training-management") && <Link href={actionHref("training-management")}>Open tasks <ArrowRight size={14} /></Link>}</header>
        {data.upcomingTasks === null ? <p className={styles.empty}>Task details are unavailable for this role.</p> : data.upcomingTasks.length ? <ul className={styles.activityList}>{data.upcomingTasks.map(task =>
          <li key={task.id}><ArrowDownRight size={16} aria-hidden="true" /><Link href={niceJobsControlHref(base, "worker-detail", query) + `&assignmentId=${encodeURIComponent(task.niceJobsAssignmentId ?? "")}`}>{task.title}</Link>
          <time dateTime={task.dueDate?.toISOString()}>{task.dueDate ? new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" }).format(task.dueDate) : "Scheduled"}</time></li>)}</ul>
        : <div className={styles.taskEmpty}><span><CalendarDays size={22} aria-hidden="true" /></span><strong>No upcoming tasks</strong><p>No tasks are due in the next seven days.</p></div>}
      </section>
    </div>
    <section className={styles.assistance} aria-label="NICEJOBS AI assistance"><Sparkles size={18} aria-hidden="true" />
      <div><strong>AI operations support</strong><p>{assistance.state === "AVAILABLE" ? "Review your authorized operations data." : "AI assistance is unavailable in this workspace."}</p></div>
      {assistance.state === "AVAILABLE" && <BossSia realm={realm} base={base} companyId={data.companyId} divisionId={data.divisionId} requestKey={randomUUID()} />}
    </section>
  </section>;
}
