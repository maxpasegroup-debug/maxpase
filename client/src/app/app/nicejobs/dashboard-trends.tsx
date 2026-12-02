import { CalendarDays, ChevronDown } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button, Card } from "@client/components/ui/primitives";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import styles from "./dashboard-trends.module.css";

import { DashboardTrendChart, type ChartSeries } from "./dashboard-trend-chart";
import { trendRangeLabel } from "./trend-range-label";
export { trendRangeLabel } from "./trend-range-label";

type Outcomes = Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>["outcomes"];
type Trend = NonNullable<Outcomes["admissionTrend"]>;
const numbers = new Intl.NumberFormat("en-IN");

export function DashboardTrends({ registration, admissions, additionalRange, today, base, resetHref, hasFilter, companyId, divisionId, opportunity, opportunityName }: {
  registration: Outcomes["registration"]; admissions: Outcomes["admissionTrend"]; today: string; base: string;
  additionalRange?: Pick<Trend, "from" | "to" | "interval" | "error"> | null;
  resetHref: string; hasFilter: boolean; companyId: string; divisionId: string | null; opportunity?: string; opportunityName: string;
}) {
  const plottedRange = registration ?? admissions;
  const range = plottedRange ?? additionalRange;
  if (!range) return null;
  const series: ChartSeries[] = [];
  if (registration) series.push({ id: "registration-trend", title: "Registration trend", unit: "registration", plural: "registrations",
    scope: "Career Hub", data: registration, color: "var(--nj-brand, #465fff)", shortLabel: "Registrations" });
  if (admissions) series.push({ id: "verified-admissions-trend", title: "Verified admissions trend", unit: "eligible admission", plural: "eligible admissions",
    scope: opportunityName, data: admissions, color: "var(--nj-chart-secondary, #528fc8)", shortLabel: "Admissions" });
  const period = trendRangeLabel(range.from, range.to);
  return <Card as="section" shadow="none" id="dashboard-trends" className={styles.panel} aria-labelledby="dashboard-trends-title">
    <header className={styles.heading}>
      <div><h2 id="dashboard-trends-title">Dashboard trends</h2><p>{period} · {range.interval} · UTC</p></div>
      <details className={styles.dateControl} open={range.error ? true : undefined}>
        <summary><CalendarDays size={15} aria-hidden="true"/> Date range <ChevronDown size={13} aria-hidden="true"/></summary>
        <nav className={styles.datePresets} aria-label="Common trend periods">{[7, 30].map(days => {
          const url = new URL(resetHref, "https://nicejobs.local");
          const from = new Date(Date.parse(today) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
          url.searchParams.set("registrationFrom", from);
          url.searchParams.set("registrationTo", today);
          return <Anchor key={days} href={url.pathname + url.search + "#dashboard-trends"} aria-current={range.from === from && range.to === today ? "true" : undefined}>Last {days} days</Anchor>;
        })}</nav>
        <Form action={base + "#dashboard-trends"} method="get" className={styles.filters} aria-label="Trend date range">
          <HiddenField name="view" value="office-admin" /><HiddenField name="companyId" value={companyId} />
          {divisionId && <HiddenField name="divisionId" value={divisionId} />}
          {opportunity && <HiddenField name="opportunity" value={opportunity} />}
          <TextField label="Start date" name="registrationFrom" type="date" defaultValue={range.from} max={today} isRequired />
          <TextField label="End date" name="registrationTo" type="date" defaultValue={range.to} max={today} isRequired />
          <Button type="submit" color="primary">Apply dates</Button>
          {hasFilter && <Anchor href={resetHref + "#dashboard-trends"}>Reset to this month</Anchor>}
        </Form>
      </details>
    </header>
    {range.error && <p className={styles.error} role="alert">{range.error} Showing this month.</p>}
    {plottedRange && <DashboardTrendChart series={series} range={plottedRange} period={period}/>}
    <div className={styles.tables}>
      {series.map(item => <details key={item.id} className={styles.values}>
        <summary>View {item.unit} counts<ChevronDown size={13} aria-hidden="true"/></summary>
        {item.data.selectedCount === 0 && <p>No {item.plural} in this date range.</p>}
        {item.id === "verified-admissions-trend" && <p>Grouped by verification date. A verified refund or cancellation can reduce an earlier period’s count.</p>}
        <div className={styles.tableScroll}><table><caption>{item.title} by period (UTC)</caption>
          <thead><tr><th scope="col">Period</th><th scope="col">Count</th></tr></thead>
          <tbody>{item.data.buckets.map(bucket => <tr key={bucket.from}><th scope="row">{trendRangeLabel(bucket.from, bucket.to)}</th><td>{numbers.format(bucket.count)}</td></tr>)}</tbody>
        </table></div>
      </details>)}
    </div>
  </Card>;
}
