import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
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
  "Mentor usage": ["mentor-control", "Manage practice scenarios"], "Monthly retention": ["active-workforce", "Open workforce directory"],
};
const rowKey = (row: AdminReportRow) => JSON.stringify([row.group, row.measure, row.opportunity, row.unit]);
const displayPeriod = (row: AdminReportRow) => row.from ? row.from === row.to ? row.from : row.from + " – " + row.to : "As of " + row.to;
const display = (row: AdminReportRow | undefined) => row ? row.value + (row.unit === "count" ? "" : " " + row.unit) : "—";

export async function AnalyticsWorkspace({ userId, base, query, views }: { userId: string; base: string; query: Query; views: string[] }) {
  const companyId = String(query.companyId), divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const { data, period, previous, activity, priorActivity, priorOverview } = await workforceCommandCenter.analyticsReport(userId,
    divisionId ? { divisionId } : {}, { from: query.registrationFrom, to: query.registrationTo, opportunity: query.opportunity }, query.compare === "1");
  const rows = [...dashboardReportRows(data), ...activity];
  const groupNames = Array.from(new Set(rows.map(r => r.group)));
  const selected = typeof query.report === "string" ? query.report.trim().slice(0, 90) : "";
  const selectedRows = rows.filter(r => !selected || r.group === selected);
  const groupBy = query.groupBy === "opportunity" || query.groupBy === "unit" ? query.groupBy : "group";
  const sections = new Map<string, AdminReportRow[]>();
  for (const row of selectedRows) {
    const heading = row[groupBy];
    if (!sections.has(heading)) sections.set(heading, []);
    sections.get(heading)!.push(row);
  }
  const currentValues = comparableRows(data, activity).filter(r => !selected || r.group === selected);
  const priorValues = priorOverview ? comparableRows(priorOverview, priorActivity).filter(r => !selected || r.group === selected) : [];
  const currentByKey = new Map(currentValues.map(r => [rowKey(r), r]));
  const priorByKey = new Map(priorValues.map(r => [rowKey(r), r]));
  const comparisonKeys = Array.from(new Set([...currentByKey.keys(), ...priorByKey.keys()]));
  const filename = "nicejobs-report-" + period.from + "-" + period.to + ".csv";
  const download = adminReportCsv(data, [...Array.from(sections.values()).flat(), ...(previous ? [
    ...currentValues.map(r => ({ ...r, group: "Current comparison · " + r.group })),
    ...priorValues.map(r => ({ ...r, group: "Previous comparison · " + r.group })),
  ] : [])], period, data.opportunity);
  return <section className={styles.page}>
    <header className={styles.heading}><div><h1>Analytics and reports</h1><p>{data.company} · {data.divisions.find(d => d.id === divisionId)?.name ?? "Authorized business areas"}</p></div>
      <div className={styles.actions}><StatementDownload filename={filename} rows={download} label="Export CSV"/><ReportPrint /></div></header>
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
      <div className={styles.actions}><Link href={niceJobsControlHref(base, "admin-reports", query)}>Reset</Link><Button color="primary" type="submit">Apply filters</Button></div></div>
    </Form>
    {period.error && <p role="alert">{period.error} Showing the current month.</p>}
    <p className={styles.context}>{period.from} – {period.to} UTC · {launchOpportunities.find(o => o.code === data.opportunity)?.name ?? "All opportunities"} · Updated {data.asOf.toISOString().replace("T", " ").slice(0, 19)} UTC</p>
    {previous && <section className={styles.panel}><h2>Period comparison</h2>
      {comparisonKeys.length ? <div className={styles.scroll} role="region" aria-label="Comparison table" tabIndex={0}><table><thead><tr><th>Measure</th><th>Scope</th><th>{previous.from} – {previous.to}</th><th>{period.from} – {period.to}</th></tr></thead>
        <tbody>{comparisonKeys.map(key => { const row = currentByKey.get(key) ?? priorByKey.get(key)!;
          return <tr key={key}><th scope="row">{row.measure}</th><td>{row.opportunity}</td><td>{display(priorByKey.get(key))}</td><td>{display(currentByKey.get(key))}</td></tr>;
        })}</tbody></table></div> : <p>This report contains point-in-time measures.</p>}</section>}
    {!sections.size && <p role="status">No report data is available for this access scope.</p>}
    {Array.from(sections, ([group, records]) => {
      const link = groupBy === "group" ? drilldowns[group] : undefined;
      return <section key={group} className={styles.panel}><header><h2>{group}</h2>
        {link && views.includes(link[0]) && <Link prefetch={false} href={niceJobsControlHref(base, link[0], query)}>{link[1]}</Link>}</header>
        <div className={styles.scroll} role="region" aria-label={group + " table"} tabIndex={0}><table><thead><tr><th>Measure</th><th>Scope</th><th>Period (UTC)</th><th>Value</th></tr></thead><tbody>
          {records.map(r => <tr key={rowKey(r) + r.from + r.to}><th scope="row">{groupBy === "group" ? r.measure : r.group + " · " + r.measure}</th><td>{r.opportunity}</td><td>{displayPeriod(r)}</td><td>{display(r)}</td></tr>)}
        </tbody></table></div></section>;
    })}
  </section>;
}
