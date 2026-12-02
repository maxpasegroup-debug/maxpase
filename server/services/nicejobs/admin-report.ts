import type { workforceCommandCenter } from "./command-center";
import { analyticsReportRows } from "./dashboard-analytics";
import { currency, formatMinor } from "./money";

type Overview = Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>;
export type AdminReportRow = { group: string; measure: string; opportunity: string; from: string; to: string; value: string | number; unit: string };
export type ReportPeriod = { from: string; to: string };

export function previousReportPeriod(period: ReportPeriod): ReportPeriod | null {
  const start = Date.parse(period.from), end = Date.parse(period.to);
  const day = 86_400_000;
  const from = new Date(start - (end - start + day)), to = new Date(start - day);
  return from.getUTCFullYear() > 0 ? { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) } : null;
}

export function reportMoney(minor: string | bigint, code: string) {
  const parsed = currency.safeParse(code);
  if (!parsed.success) return { value: String(minor), unit: code + " minor units" };
  const amount = formatMinor(minor, parsed.data);
  return { value: amount.replace(code + " ", ""), unit: code };
}

export function dashboardReportRows(data: Overview, includeRecentWeeks = false): AdminReportRow[] {
  const o = data.outcomes, today = data.asOf.toISOString().slice(0, 10);
  const selected = data.opportunity ?? "All opportunities", all = "All opportunities";
  const rows: AdminReportRow[] = [];
  function add(group: string, measure: string, value: number | string | null, opportunity = selected, from = "", to = today, unit = "count") {
    if (value !== null) rows.push({ group, measure, value, opportunity, from, to, unit });
  }
  if (o.registration) {
    add("Registrations", "Registered participants", o.registration.total, "Career Hub");
    if (includeRecentWeeks) for (const week of o.registration.recentWeeks)
      add("Registrations", "Weekly registrations (latest six weeks)", week.count, "Career Hub", week.from, week.to);
    for (const b of o.registration.buckets) add("Registrations", "New registrations", b.count, "Career Hub", b.from, b.to);
  }
  add("Workforce", "Active participants", o.activeParticipants);
  add("Onboarding", "Approved onboarding completions", o.onboardingCompletions);
  add("Enquiries and admissions", "Participant enquiries", o.enquiriesGenerated);
  add("Enquiries and admissions", "Admissions pending verification", o.pending);
  add("Enquiries and admissions", "Verified eligible admissions", o.eligible);
  for (const b of o.admissionTrend?.buckets ?? []) add("Enquiries and admissions", "Eligible admissions by verification date", b.count, selected, b.from, b.to);
  if (o.enquiryFunnel) {
    const { from, to, enquiries, recorded, verified } = o.enquiryFunnel;
    for (const [measure, value] of [["Participant enquiries created", enquiries], ["Enquiries with a recorded admission", recorded], ["Enquiries with a verified admission", verified]] as const)
      add("Conversion funnel", measure, value, selected, from, to);
  }
  for (const p of o.comparison) {
    add("Partner comparison", "Opportunity assignments", p.assignments, p.code);
    add("Partner comparison", "Active " + p.role + "s", p.activePeople, p.code);
    add("Partner comparison", "Admissions pending verification", p.pending, p.code);
    add("Partner comparison", "Verified eligible admissions", p.eligible, p.code);
  }
  for (const item of data.metrics) {
    if (item.state === "AVAILABLE") add("Operations", item.label, item.value, ["workers", "active"].includes(item.key) ? selected : all);
  }
  if (o.financeAttention) {
    const finance = o.financeAttention;
    for (const [label, value] of [["Earnings awaiting action", finance.incentives], ["Adjustments awaiting action", finance.adjustments], ["Settlements awaiting action", finance.settlements], ["Payouts awaiting verification", finance.payouts], ["Failed wallet reconciliations", finance.exceptions]] as const)
      add("Finance", label, value);
  }
  for (const row of o.incentiveLiabilities ?? []) {
    const { value, unit } = reportMoney(row.amountMinor, row.currency);
    add("Finance", "Outstanding incentive liability", value, selected, "", today, unit);
  }
  if (o.incentiveLiabilities?.length === 0) add("Finance", "Currencies with posted liabilities", 0);
  if (o.approvedPayouts !== null) {
    add("Finance", "Approved payout requests", o.approvedPayouts.reduce((sum, row) => sum + row._count._all, 0));
    for (const row of o.approvedPayouts) {
      if (row._sum.amountMinor === null) continue;
      const { value, unit } = reportMoney(row._sum.amountMinor, row.currency);
      add("Finance", "Approved payout amount", value, selected, "", today, unit);
    }
  }
  for (const row of data.incentiveTotals ?? []) {
    if (row._sum.amountMinor === null) continue;
    const { value, unit } = reportMoney(row._sum.amountMinor, row.currency);
    add("Finance", "Incentives posted this month", value, all, today.slice(0, 7) + "-01", today, unit);
  }
  return rows.concat(analyticsReportRows(o.analytics, data.opportunity, data.asOf));
}

export function adminReportCsv(data: Pick<Overview, "asOf" | "companyId" | "divisionId">, rows: AdminReportRow[], period: ReportPeriod, opportunity?: string) {
  const context = [data.companyId, data.divisionId ?? "Authorized divisions", data.asOf.toISOString(), period.from, period.to, opportunity ?? "All opportunities"];
  return [
    ["Company ID", "Division scope", "Read at (UTC)", "Selected start (UTC)", "Selected end (UTC)", "Selected opportunity", "Report", "Measure", "Measure scope", "From (UTC)", "Through (UTC)", "Value", "Unit"],
    ...rows.map(r => [...context, r.group, r.measure, r.opportunity, r.from, r.to, r.value, r.unit]),
  ];
}

export function comparableRows(data: Overview, activity: AdminReportRow[]) {
  const result = activity.filter(r => r.group !== "Monthly retention"), scope = data.opportunity ?? "All opportunities";
  const { registration, admissionTrend, enquiryFunnel } = data.outcomes;
  function append(range: ReportPeriod, group: string, measure: string, value: number, opportunity = scope) {
    result.push({ group, measure, opportunity, from: range.from, to: range.to, value, unit: "count" });
  }
  const analytics = data.outcomes.analytics;
  if (analytics.mission) {
    append(analytics, "Workforce and finance trends", "Mission completions", analytics.mission.buckets.reduce((sum, bucket) => sum + bucket.completions, 0));
  }
  for (const series of analytics.liability ?? []) {
    const last = series.buckets.at(-1);
    if (last) result.push({ group: "Workforce and finance trends", measure: "Closing incentive liability", opportunity: scope,
      from: analytics.from, to: analytics.to, value: last.amountMinor, unit: series.currency + " minor units" });
  }
  if (registration) append(registration, "Registrations", "New registrations", registration.selectedCount, "Career Hub");
  if (admissionTrend) append(admissionTrend, "Enquiries and admissions", "Eligible admissions by verification date", admissionTrend.selectedCount);
  if (enquiryFunnel) {
    append(enquiryFunnel, "Conversion funnel", "Participant enquiries created", enquiryFunnel.enquiries);
    append(enquiryFunnel, "Conversion funnel", "Enquiries with a recorded admission", enquiryFunnel.recorded);
    append(enquiryFunnel, "Conversion funnel", "Enquiries with a verified admission", enquiryFunnel.verified);
  }
  return result;
}
