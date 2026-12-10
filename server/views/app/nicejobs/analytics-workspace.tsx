import { CalendarDays, ChevronDown, Clock3, Layers3, SlidersHorizontal } from "lucide-react";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Anchor } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { launchOpportunities } from "@server/services/nicejobs/in-house-opportunity";
import { adminReportCsv, comparableRows, dashboardReportRows, type AdminReportRow } from "@server/services/nicejobs/admin-report";
import { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import { StatementDownload } from "./statement-download";
import { ReportPrint } from "./report-print";
import styles from "./analytics.module.css";

type Query = Record<string, string | string[] | undefined>;
const drilldowns: Record<string, [string, string]> = {
  Registrations: ["registered-participants", "Open participant directory"], Onboarding: ["onboarding", "Review enrollments"],
  "Level progression": ["programme-management", "Review journey requirements"],
  "Workforce and finance trends": ["office-admin", "Open dashboard trends"],
  Training: ["training-management", "Manage training"], Counselling: ["lead-pool", "Open lead pool"],
  Workforce: ["active-workforce", "View workforce"], "Enquiries and admissions": ["admissions", "Review admissions"],
  "Conversion funnel": ["lead-pool", "Open lead pool"], Finance: ["finance-wallets", "Review wallets"],
  "Paid incentives": ["finance-payouts", "Review payout requests"], Support: ["participant-support-queue", "Open support queue"],
  Operations: ["workforce-command", "Open operations queue"], Performance: ["performance", "Open performance reviews"],
  "Monthly retention": ["active-workforce", "Open workforce directory"],
};
const rowKey = (row: AdminReportRow) => JSON.stringify([row.group, row.measure, row.opportunity, row.unit]);
const displayPeriod = (row: AdminReportRow) => row.from ? row.from === row.to ? row.from : row.from + " – " + row.to : "As of " + row.to;
const display = (row: AdminReportRow | undefined) => row ? row.value + (row.unit === "count" ? "" : " " + row.unit) : "—";

function ReportTable({ label, columns, rows }: {
  label: string;
  columns: string[];
  rows: { key: string; cells: string[] }[];
}) {
  return <div className={styles.scroll}>
    <table className={styles.reportTable} aria-label={label} role="table">
      <thead role="rowgroup"><tr role="row">{columns.map(column =>
        <th key={column} scope="col" role="columnheader">{column}</th>
      )}</tr></thead>
      <tbody role="rowgroup">{rows.map(({ key, cells }) => <tr key={key} role="row">
        <th scope="row" role="rowheader">{cells[0]}</th>
        {cells.slice(1).map((value, index) => <td key={columns[index + 1]} role="cell">
          <span className={styles.cellLabel} aria-hidden="true">{columns[index + 1]}</span>
          <span>{value}</span>
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export async function AnalyticsWorkspace({ userId, base, query, views }: { userId: string; base: string; query: Query; views: string[] }) {
  const companyId = String(query.companyId), divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const report = await workforceCommandCenter.analyticsReport(userId,
    divisionId ? { divisionId } : {}, { from: query.registrationFrom, to: query.registrationTo, opportunity: query.opportunity }, query.compare === "1");
  const { data, period, previous, priorOverview } = report;
  const visibleInAdmin = (row: AdminReportRow) => row.group !== "Mentor usage";
  const activity = report.activity.filter(visibleInAdmin);
  const rows = [...dashboardReportRows(data), ...activity];
  const groupNames = Array.from(new Set(rows.map(r => r.group)));
  const requested = typeof query.report === "string" ? query.report.trim().slice(0, 90) : "";
  const selected = requested === "Mentor usage" ? "" : requested;
  const selectedRows = rows.filter(r => !selected || r.group === selected);
  const groupBy = query.groupBy === "opportunity" || query.groupBy === "unit" ? query.groupBy : "group";
  const sections = new Map<string, AdminReportRow[]>();
  for (const row of selectedRows) {
    const heading = row[groupBy];
    if (!sections.has(heading)) sections.set(heading, []);
    sections.get(heading)!.push(row);
  }
  const currentValues = comparableRows(data, activity).filter(r => !selected || r.group === selected);
  const priorValues = priorOverview ? comparableRows(priorOverview, report.priorActivity.filter(visibleInAdmin)).filter(r => !selected || r.group === selected) : [];
  const currentByKey = new Map(currentValues.map(r => [rowKey(r), r]));
  const priorByKey = new Map(priorValues.map(r => [rowKey(r), r]));
  const comparisonKeys = Array.from(new Set([...currentByKey.keys(), ...priorByKey.keys()]));
  const filename = "nicejobs-report-" + period.from + "-" + period.to + ".csv";
  const download = adminReportCsv(data, [...Array.from(sections.values()).flat(), ...(previous ? [
    ...currentValues.map(r => ({ ...r, group: "Current comparison · " + r.group })),
    ...priorValues.map(r => ({ ...r, group: "Previous comparison · " + r.group })),
  ] : [])], period, data.opportunity);
  const periodLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .formatRange(new Date(period.from + "T00:00:00Z"), new Date(period.to + "T00:00:00Z"));
  const opportunityLabel = launchOpportunities.find(o => o.code === data.opportunity)?.name ?? "All opportunities";
  const registration = data.outcomes.registration;
  const peak = Math.max(1, ...(registration?.buckets.map(bucket => bucket.count) ?? []));
  return <section className={`${styles.page} ${styles.reports}`}>
    <header className={styles.heading}><div><h1>Analytics and reports</h1><p>{data.company} · {data.divisions.find(d => d.id === divisionId)?.name ?? "Authorized business areas"}</p></div>
      <div className={styles.actions}><StatementDownload filename={filename} rows={download} label="Export CSV"/><ReportPrint /></div></header>
    <div className={styles.reportContext}>
      <span><CalendarDays aria-hidden="true"/>{periodLabel} UTC</span>
      <span><Layers3 aria-hidden="true"/>{opportunityLabel}</span>
      <span><Clock3 aria-hidden="true"/>Updated <time dateTime={data.asOf.toISOString()}>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(data.asOf)} UTC</time></span>
    </div>
    <details key={JSON.stringify([companyId, divisionId, selected, groupBy, data.opportunity, period.from, period.to, !!previous, period.error])} className={styles.filterPanel} open={period.error ? true : undefined}>
      <summary><SlidersHorizontal size={17} aria-hidden="true"/><strong>Report filters</strong><span>{selected || "All reports"}{previous ? " · Comparing periods" : ""}</span><ChevronDown size={16} aria-hidden="true"/></summary>
    <Form method="get" action={base} className={styles.filters} aria-label="Report filters">
      <HiddenField name="view" value="admin-reports"/><HiddenField name="companyId" value={companyId}/>
      {divisionId && <HiddenField name="divisionId" value={divisionId}/>}
      <ChoiceField label="Report" name="report" defaultValue={selected} options={[
        { value: "", label: "All reports" }, ...(selected && !sections.size ? [{ value: selected, label: "Report unavailable" }] : []),
        ...groupNames.map(group => ({ value: group, label: group })),
      ]}/>
      <ChoiceField name="groupBy" label="Group by" defaultValue={groupBy} options={[
        { value: "group", label: "Report" }, { value: "opportunity", label: "Opportunity or scope" }, { value: "unit", label: "Unit or currency" },
      ]}/>
      <ChoiceField label="Opportunity" name="opportunity" defaultValue={data.opportunity ?? ""} options={[
        { value: "", label: "All opportunities" }, ...launchOpportunities.map(o => ({ value: o.code, label: o.name })),
      ]}/>
      <TextField type="date" name="registrationFrom" label="Start date (UTC)" defaultValue={period.from} max={data.asOf.toISOString().slice(0, 10)} isRequired/>
      <TextField type="date" name="registrationTo" label="End date (UTC)" defaultValue={period.to} max={data.asOf.toISOString().slice(0, 10)} isRequired/>
      <div className={styles.filterFooter}><Checkbox className={styles.check} name="compare" value="1" defaultSelected={!!previous}>Compare previous period</Checkbox>
      <div className={styles.actions}><Anchor href={niceJobsControlHref(base, "admin-reports", query)}>Reset</Anchor><Button color="primary" type="submit">Apply filters</Button></div></div>
    </Form></details>
    {period.error && <p role="alert">{period.error} Showing the current month.</p>}
    {sections.size > 1 && groupBy === "group" && <nav className={styles.reportNav} data-admin-tabs="" aria-label="Jump to report">
      {Array.from(sections.keys(), (name, index) => <Anchor key={name} href={"#report-section-" + index}>{name}</Anchor>)}
    </nav>}
    {previous && <section className={styles.panel}><h2>Period comparison</h2>
      {comparisonKeys.length ? <ReportTable label="Period comparison"
        columns={["Measure", "Scope", previous.from + " – " + previous.to, period.from + " – " + period.to]}
        rows={comparisonKeys.map(key => {
          const current = currentByKey.get(key), prior = priorByKey.get(key);
          const row = current ?? prior!;
          return { key, cells: [row.measure, row.opportunity, display(prior), display(current)] };
        })}/> : <p>This report contains point-in-time measures.</p>}</section>}
    {!sections.size && <p role="status">No report data is available for this access scope.</p>}
    {Array.from(sections, ([group, records], index) => {
      const link = groupBy === "group" ? drilldowns[group] : undefined;
      return <section key={group} id={"report-section-" + index} className={styles.panel}><header><h2>{group}</h2>
        {link && views.includes(link[0]) && <AdminNavLink href={niceJobsControlHref(base, link[0], query)} prefetch={false}>{link[1]}</AdminNavLink>}</header>
        {groupBy === "group" && group === "Registrations" && registration && <div className={styles.registrationSummary}>
          <div><span>New registrations in period</span><strong>{registration.selectedCount.toLocaleString("en-GB")}</strong></div>
          <div><span>Total registered participants</span><strong>{registration.total.toLocaleString("en-GB")}</strong></div>
          {!!registration.buckets.length && <figure><figcaption>Registrations over time</figcaption>
            <div className={styles.bars} aria-hidden="true">{registration.buckets.map(bucket => <i key={bucket.from}
              title={bucket.from + " – " + bucket.to + " · " + bucket.count} style={{ height: (bucket.count / peak * 100) + "%" }}/>)}</div>
          </figure>}
        </div>}
        <ReportTable label={group} columns={["Measure", "Scope", "Period (UTC)", "Value"]}
          rows={records.map(r => ({ key: rowKey(r) + r.from + r.to, cells: [
            groupBy === "group" ? r.measure : r.group + " · " + r.measure,
            r.opportunity, displayPeriod(r), display(r),
          ] }))}/></section>;
    })}
  </section>;
}
