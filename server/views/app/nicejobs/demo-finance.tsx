import { AdmissionCalculator } from "@client/app/app/nicejobs/admission-calculator";
import { opportunities } from "@demo/catalog";
import { StatementDownload } from "./statement-download";
import type { ReactNode } from "react";
import { monthSummary, nextMonth, type DemoState, type DemoCommand } from "@demo/engine";
import { incentiveTable } from "@demo/policy";
import { Button, Progress } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { TextField } from "@client/components/ui/form-fields";
import { OverviewMonthPicker } from "@client/app/app/nicejobs/overview-progress-month";
import { demoCommandAction } from "@server/view-actions/ssr-function";
import { EarningsCard, monthLabel } from "./overview-progress";
import { ArrowRight, Target } from "lucide-react";
import { ProfileSetting } from "./participant-profile";
import ui from "@client/app/app/nicejobs/overview.module.css";
import s from "@client/app/app/nicejobs/overview-progress.module.css";
import profile from "@client/app/app/nicejobs/participant-profile.module.css";

export const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
export type DemoViewProps = { state: DemoState; revision: number; base: string; view: string; query: Record<string, string | string[] | undefined> };

function Command({ revision, command, returnTo, label, children }: { revision: number; command: DemoCommand; returnTo: string; label: string; children?: ReactNode }) {
  return <Form action={demoCommandAction}><HiddenField name="revision" value={String(revision)}/>
    <HiddenField name="command" value={JSON.stringify(command)}/><HiddenField name="returnTo" value={returnTo}/>{children}
    <Button type="submit" size="sm" className={ui.secondary}><FormPendingLabel>{label}</FormPendingLabel></Button></Form>;
}

export function DemoPlan({ state, revision, base, view }: Pick<DemoViewProps, "state" | "revision" | "base" | "view">) {
  const monthly = monthSummary(state), remaining = Math.max(0,monthly.target-monthly.earned);
  const targetUrl = base + "?view=" + view;
  const progress = <Progress value={Math.min(100, Math.max(0, 100 * monthly.earned / monthly.target))} aria-label="Monthly earning goal" />;
  const editor = <Disclosure title="Edit target"><Command revision={revision} command={{ type: "set-target", target: monthly.target }} returnTo={targetUrl} label="Save target">
    <TextField key={monthly.target} type="number" min={1} step={1} name="target" label="Monthly target in rupees" defaultValue={monthly.target} isRequired className="mb-3"/>
    <Link href={targetUrl}>Cancel</Link>
  </Command></Disclosure>;
  if (view === "worker-profile") {
    return <ProfileSetting id="nicejobs-monthly-target" title="Monthly earning target" icon={<Target size={20} />}
      action={<Link className={profile.planLink} aria-label="View my plan" href={base + "?view=vision"}>Plan <ArrowRight size={14} aria-hidden="true" /></Link>}>
      <dl className={profile.facts}>
        <div><dt>Monthly target</dt><dd>{money(monthly.target)}</dd></div>
        <div><dt>Verified earnings</dt><dd>{money(monthly.earned)}</dd></div>
      </dl>
      {progress}
      {editor}
    </ProfileSetting>;
  }
  const required = monthly.policy.aggregation==="SHARED" ? incentiveTable(monthly.policy).find(r=>r.total>=monthly.target) : null;
  const admissionsNeeded = !remaining ? 0 : required ? Math.max(0,required.admissions-monthly.verifiedAdmissions) : null;
  return <section className={ui.card} id="nicejobs-monthly-target"><h2>Monthly earning target</h2>
    <p>{monthLabel(state.month)} · {monthly.policy.timezone}</p>
    <dl className={s.metrics}><div><dt>Target</dt><dd>{money(monthly.target)}</dd></div><div><dt>Verified earnings</dt><dd>{money(monthly.earned)}</dd></div>
      <div><dt>Remaining</dt><dd>{money(remaining)}</dd></div><div><dt>Verified admissions</dt><dd>{monthly.verifiedAdmissions}</dd></div>
      <div><dt>Estimated additional admissions</dt><dd>{admissionsNeeded ?? "Outside the published table"}</dd></div></dl>
    {progress}
    {editor}
    <p>Review open enquiries and follow up with learners who agreed to a counselling call. Estimates depend on independent admission verification.</p>
    <div className={ui.actions}><Link href={base+"?view=earnings-overview#incentive-policy"}>View policy and calculate earnings</Link>
    <Link href={base+"?view=monthly-review"}>View monthly plan</Link><Link href={base+"?view=mentor"}>Ask Mentor</Link></div></section>;
}

export function DemoEarnings({ state, revision, view, query, base }: DemoViewProps) {
  const review = view === "monthly-review";
  const requested = typeof query.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) && query.month<=state.month ? query.month : state.month;
  const cycle = state.cycles.find(c => c.month === requested);
  const summary = cycle ? monthSummary(state,requested) : null;
  const filter = ["CREDIT","REVERSAL","POLICY_REQUIRED"].find(v=>v===query.status);
  const path = (args:Record<string,string>)=>base+"?"+new URLSearchParams({view,month:requested,...args});
  if (!summary) return <section className={ui.card}><h1>{review?"Monthly Review":"My Earnings"}</h1>
    <p>No demo cycle exists for {monthLabel(requested)}.</p><Link href={base+"?view="+view}>Return to current month</Link></section>;
  const entries=summary.ledger.filter(e=>!filter || e.type===filter);
  const table=incentiveTable(summary.policy);
  return <div className={ui.page}><header className={s.pageHeader}><h1 className={ui.heading}>{review ? "Monthly Review" : "My Earnings"}</h1>
    <OverviewMonthPicker base={base} view={view} current={state.month} selected={requested} label={monthLabel(requested)}/></header>
    <EarningsCard base={base} label="Monthly goal" goal={money(summary.target)} percent={Math.max(0,Math.min(100,Math.floor(summary.earned*100/summary.target)))}
      value={BigInt(summary.earned)*100n} admissions={summary.verifiedAdmissions} remaining={BigInt(Math.max(summary.target-summary.earned,0))*100n}
      source={"Verified demo credits and recorded corrections in "+summary.policy.timezone+"."}/>
    <section className={ui.card}><h2>Payment status</h2><dl className={s.metrics}>
      <div><dt>Pending estimate</dt><dd>{money(summary.pendingEstimate)}</dd></div>
      <div><dt>Paid</dt><dd>{money(0)}</dd></div><div><dt>Available for payment</dt><dd>{money(0)}</dd></div></dl>
      <p>{summary.pendingAdmissions} awaiting verification. This rehearsal records no approved payouts or payable funds.</p>
      {summary.awaitingPolicy>0 && <p>{summary.awaitingPolicy} verified admissions await an additional published rate.</p>}</section>
    {review && <section className={ui.card}><h2>{summary.earned>=summary.target?"Monthly target achieved":requested===state.month?"Current cycle":"Cycle closed below target"}</h2>
      <p>{money(summary.earned)} of {money(summary.target)}. Training, unlocked opportunities and open follow-ups carry forward when a new calendar month starts.</p>
      {requested===state.month && <Command revision={revision} command={{type:"start-month",month:nextMonth(state.month)}} returnTo={base+"?view=monthly-review"} label="Start next month"/>}</section>}
    <section className={ui.card} id="incentive-policy"><h2>{summary.policy.name}</h2>
      <p>{summary.policy.aggregation==="SHARED" ? "This policy combines eligible admissions from the listed assignments." : "This policy calculates each eligible opportunity separately."}
        {" "+summary.policy.opportunityIds.map(id=>opportunities.find(o=>o.id===id)?.title).join(" and ")}. Rates apply by verification month in {summary.policy.timezone}.</p>
      <Disclosure title="Calculate earnings from the published table"><AdmissionCalculator totals={[money(0), ...table.map(row=>money(row.total))]}/><table><thead><tr><th>Admissions</th><th>Cumulative estimate</th><th>New credit</th></tr></thead>
      <tbody>{table.map(r=><tr key={r.admissions}><td>{r.admissions}</td><td>{money(r.total)}</td><td>{money(r.increment)}</td></tr>)}</tbody></table></Disclosure>
      <p>Admissions beyond {table.length} require another published rate. Local demo figures are illustrative.</p></section>
    <section className={ui.card}><h2>Transactions</h2><nav className={ui.actions} aria-label="Transaction status">
      {["all","CREDIT","REVERSAL","POLICY_REQUIRED"].map(status=><Link key={status} href={path(status==="all"?{}:{status})} aria-current={(filter??"all")===status?"page":undefined}>
      {({all:"All",CREDIT:"Credits",REVERSAL:"Adjustments and reversals",POLICY_REQUIRED:"Awaiting policy"})[status]}</Link>)}</nav>
      {entries.length?<ul>{entries.map(e=><li key={e.id}><Disclosure title={e.at.slice(0,10)+" · "+money(e.amount)+" · "+e.type.replaceAll("_"," ").toLowerCase()}>
        <p>{opportunities.find(o=>o.id===e.opportunityId)?.title} · {e.reason}</p><p>Earned in {monthLabel(e.earnedMonth)} · {e.policyId}</p>
        <Link href={base+"?view=admission-tracker&admissionId="+encodeURIComponent(e.admissionId)}>View source admission</Link></Disclosure></li>)}</ul>:<p>No transactions match this view.</p>}
      <StatementDownload filename={"nicejobs-demo-"+requested+".csv"} rows={[["Date","Opportunity","Admission","Status","INR","Reason"],...entries.map(e=>[e.at,e.opportunityId,e.admissionId,e.type,e.amount,e.reason])]}/></section>
    <section className={ui.card}><h2>Monthly history</h2>{state.cycles.map(c=><p key={c.month}><Link href={path({month:c.month})}>{monthLabel(c.month)}</Link>
      {" · "+money(monthSummary(state,c.month).earned)}</p>)}</section>
    <div className={ui.actions}><Link href={base+"?view=admission-tracker"}>Open Admission Tracker</Link><Link href={base+"?view=worker-help"}>Ask for support</Link></div></div>;
}

export { DemoAdmissions } from "./demo-admissions";
