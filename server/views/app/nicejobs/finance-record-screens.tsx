import type { ReactNode } from "react";
import { Anchor } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import { RecordsTable } from "@client/components/ui/records-table";
import { Form } from "@client/components/ui/form";
import { Button } from "@client/components/ui/primitives";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import type { FinanceRecord, financeService } from "@server/services/nicejobs/finance";
import { currency, formatMinor } from "@server/services/nicejobs/money";
import { StatementDownload } from "./statement-download";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import f from "@client/app/app/nicejobs/finance-records.module.css";

type WalletList = Awaited<ReturnType<typeof financeService.list>>;
type Wallet = Awaited<ReturnType<typeof financeService.wallet>>;
type Incentive = Awaited<ReturnType<typeof financeService.explanation>>;
type Statement = Awaited<ReturnType<typeof financeService.statementDetail>>;
type Href = (changes: Record<string, string | undefined>) => string;
type Value = (field: string) => string | undefined;

const labels: Record<string, string> = {
  PAID: "Verified payment", PROVIDER_NOT_CONFIGURED: "Awaiting transfer evidence", NOT_REQUESTED: "No payout requested",
  UNDER_REVIEW: "Under review", CALCULATED: "Calculated", NO_PAYABLE_RESULT: "No payable result",
};
const label = (value: string) => labels[value] ?? (value.charAt(0) + value.slice(1).toLowerCase()).replaceAll("_", " ");
const money = (value: string | null | undefined, code: string | undefined) => value == null ? "Unavailable" : formatMinor(value, currency.parse(code));

export function Stamp({ date }: { date: Date | string }) {
  const instant = new Date(date);
  return <time dateTime={instant.toISOString()}>{instant.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC", hour12: false, ...(instant.getUTCMilliseconds() && { fractionalSecondDigits: 3 as const }) })} UTC</time>;
}
function Period({ start, end }: { start: Date; end: Date }) {
  return <><Stamp date={start}/> to <Stamp date={end}/> (end exclusive)</>;
}
export function Badge({ value }: { value: string }) {
  return <span className={s.badge + " " + f.badge} data-status={value}>{label(value)}</span>;
}
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <div><dt>{name}</dt><dd>{children}</dd></div>;
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <section className={s.empty}><h2>{title}</h2><p>{children}</p></section>;
}
function Pager({ href, cursor, next, name }: { href: Href; cursor?: string; next: string | null; name: string }) {
  return (cursor || next) && <nav className={s.pager} aria-label={name}>{cursor && <Anchor href={href({ cursor: undefined })}>First page</Anchor>}
    {next && <Anchor href={href({ cursor: next })}>Next page</Anchor>}</nav>;
}
function FilterFields({ value, names }: { value: Value; names: string[] }) {
  return <>{names.map(key => value(key) && <HiddenField key={key} name={key} value={value(key)}/>)}</>;
}

export function WalletScreen({ wallets, wallet, href, drill, value, filters, base, back }: {
  wallets: WalletList; wallet: Wallet | null; href: Href; drill: Href; value: Value; filters: ReactNode; base: string; back: ReactNode;
}) {
  const filtersFirst = wallets.records.length > 1 || Boolean(value("search") || value("status") || value("cursor"));
  if (!wallet) return <>
    {filtersFirst && filters}
    {wallets.records.map(w => <article className={s.panel} key={w.id}>
      <div className={s.titleRow}><h2>{w.currency} wallet</h2><Badge value={w.status}/></div><p className={s.secondary}>{w.employee} · {w.division}</p>
      <div className={s.panel + " " + f.balance}><span>Available posted funds</span><strong className={f.amount}>{money(w.availableMinor, w.currency)}</strong>
        <Anchor href={drill({ view: "worker-wallet", walletId: w.id })}>View transactions</Anchor></div>
      <dl className={f.balances}>
        <Fact name="Verified posted balance">{money(w.postedMinor, w.currency)}</Fact><Fact name="Reserved for review">{money(w.reservedMinor, w.currency)}</Fact>
        <Fact name="Pending incentives">{money(w.pendingMinor, w.currency)}</Fact><Fact name="Approved, awaiting posting">{money(w.approvedMinor, w.currency)}</Fact>
        <Fact name="Reserved for payout">{money(w.reservedForPayoutMinor, w.currency)}</Fact><Fact name="Verified payments">{money(w.paidMinor, w.currency)}</Fact>
      </dl>
    </article>)}
    {!wallets.records.length && <Empty title={value("search") || value("status") ? "No matching wallets" : value("cursor") ? "End of the wallet list" : "No wallet available"}>
      {value("search") || value("status") ? "Change the filters to look for another wallet." : value("cursor") ? "Return to the first page to see earlier wallets." : "Your balance and transaction history will appear when a wallet is opened for an authorized assignment."}</Empty>}
    <Pager href={href} cursor={value("cursor")} next={wallets.nextCursor} name="Wallet pages"/>
    {!filtersFirst && filters}<p className={s.secondary}>Posted balances include credits, corrections and settlement debits. Earned funds remain available independently of training level.</p>
  </>;
  const selected = Boolean(value("entryId"));
  return <>{back}<section className={s.panel}><div className={s.titleRow}><h2>{wallet.currency} wallet</h2><Badge value={wallet.status}/></div>
    <dl className={f.balances}><Fact name="Available posted funds">{money(wallet.availableMinor,wallet.currency)}</Fact>
      <Fact name="Verified posted balance">{money(wallet.postedMinor,wallet.currency)}</Fact><Fact name="Reserved for review">{money(wallet.reservedMinor,wallet.currency)}</Fact>
      <Fact name="All unposted incentives">{money(wallet.pendingMinor,wallet.currency)}</Fact><Fact name="Reserved for payout">{money(wallet.reservedForPayoutMinor,wallet.currency)}</Fact>
      <Fact name="Verified payments">{money(wallet.transferredMinor,wallet.currency)}</Fact></dl></section>
    <section className={s.group}><h2>{selected ? "Transaction detail" : "Transaction history"}</h2>
      {!selected && <Form method="get" action={base} className={s.filters}>
        <FilterFields value={value} names={["view","walletId","companyId","divisionId","assignmentId","policyVersionId","fromRecords"]}/>
        <TextField name="search" label="Transaction description" maxLength={200} defaultValue={value("search")}/>
        <TextField name="month" type="month" label="Posting month (UTC)" defaultValue={value("month")}/>
        <ChoiceField name="ledgerType" label="Entry type" defaultValue={value("ledgerType") ?? ""} options={[{ value:"", label:"All entries" }, ...["CREDIT","ADJUSTMENT","REVERSAL","SETTLEMENT"].map(v => ({value:v,label:label(v)}))]}/>
        <div className={s.actions}><Button type="submit" color="primary">Filter transactions</Button>
          {(value("search") || value("month") || value("ledgerType")) && <Anchor href={href({ search:undefined,month:undefined,ledgerType:undefined,cursor:undefined })}>Clear filters</Anchor>}</div></Form>}
      {wallet.ledger.length ? <RecordsTable className={f.records} label="Wallet entries" columns={["Transaction", "Amount", "Recorded (UTC)", "Source"]} rows={wallet.ledger.map(row=>({
        key:row.id,cells:[<div key="entry"><strong>{label(row.type)}</strong><p>{row.description}</p><Badge value={row.status}/><code className={f.reference}>{row.id}</code>
          {!selected && <Anchor href={href({entryId:row.id})}>View transaction</Anchor>}</div>,
          <strong className={f.amount} key="amount">{money(row.amountMinor,row.currency)}</strong>,<Stamp key="date" date={row.createdAt}/>,
          <div key="source"><p>{row.earning?.policyVersion.policy.name ?? row.adjustment?.policyVersion.policy.name ?? row.statement?.period.policyVersion.policy.name ?? (row.trackerParticipantId ? "Admission Tracker" : "No linked policy")}</p>
            {row.earningId && <Anchor href={drill({ view:"worker-incentive-detail",earningId:row.earningId })}>Incentive source</Anchor>}
            {row.statementId && <Anchor href={drill({ view:"worker-statement",statementId:row.statementId })}>Settlement source</Anchor>}</div>]
      }))}/> : <Empty title={selected ? "Transaction unavailable" : "No posted transactions in this view"}>
        {selected ? "Return to the transaction history to choose an available entry." : "Posted entries matching the selected filters will appear here."}</Empty>}
      {!selected && <Pager href={href} cursor={value("cursor")} next={wallet.nextCursor} name="Transaction pages"/>}
    </section></>;
}

function RuleDetails({ rule, code }: { rule: Incentive["rule"]; code: string }) {
  const amount = (minor: string) => money(minor,code);
  switch (rule.type) {
    case "FIXED_AMOUNT": return <Fact name="Fixed amount">{amount(rule.amountMinor)}</Fact>;
    case "PER_UNIT": return <Fact name="Rate per unit">{amount(rule.rateMinor)}</Fact>;
    case "PERCENTAGE": return <><Fact name="Base amount">{amount(rule.baseMinor)}</Fact><Fact name="Rate">{rule.basisPoints} basis points</Fact></>;
    case "THRESHOLD": return <><Fact name="Minimum actual">{rule.minimumActual}</Fact><Fact name="Threshold amount">{amount(rule.amountMinor)}</Fact></>;
    case "TIERED": return <Fact name="Tiers"><ul>{rule.tiers.map(t=><li key={t.minimumActual}>Minimum {t.minimumActual} · {amount(t.amountMinor)}</li>)}</ul></Fact>;
    case "CUSTOM_POLICY": return <Fact name="Policy reference">{rule.reference}</Fact>;
    case "ADMISSION_BONUS": return <><Fact name="Per admission">{amount(rule.perAdmissionMinor)}</Fact><Fact name="Admissions per milestone">{rule.milestoneEvery}</Fact><Fact name="Milestone bonus">{amount(rule.milestoneBonusMinor)}</Fact></>;
    case "MARGINAL_MILESTONE": return <><Fact name="Base rate">{amount(rule.baseRateMinor)}</Fact><Fact name="Milestone size">{rule.milestoneSize}</Fact>
      <Fact name="Tier increment">{rule.increment.kind === "PERCENT" ? rule.increment.percent + "%" : amount(rule.increment.amountMinor)}</Fact>
      {rule.maxTier !== undefined && <Fact name="Maximum tier">{rule.maxTier}</Fact>}</>;
    case "MONTHLY_CUMULATIVE": return <><Fact name="Accounting timezone">{rule.timezone}</Fact><Fact name="Job scope">{rule.sharedJobVersionIds.length ? rule.sharedJobVersionIds.join(", ") : "Publishing job"}</Fact>
      <Fact name="Cumulative amounts"><ol>{rule.totalsMinor.map((n,i)=><li key={i}>{i+1} · {amount(n)}</li>)}</ol></Fact></>;
  }
}
export function IncentiveDetail({ item, back, actions, admission, taskHref }: { item: Incentive | null; back: ReactNode; actions: ReactNode; admission?: string; taskHref?: (id: string) => string }) {
  if (!item) return <>{back}<Empty title="Choose an incentive">Open an incentive from your financial records to see its calculation and evidence.</Empty></>;
  return <>{back}<section className={s.panel + " " + f.balance}><div className={s.titleRow}><h2>{item.policy}</h2><Badge value={item.status}/></div>
    <p className={s.secondary}>Policy version {item.policyVersion}</p><strong className={f.amount}>{item.amountMinor === null && item.eligibility === "NO_PAYABLE_RESULT" ? "No payable amount" : money(item.amountMinor,item.currency)}</strong>
    <dl className={s.facts}><Fact name="Eligibility"><Badge value={item.eligibility}/></Fact><Fact name="Earning period"><Period start={item.periodStart} end={item.periodEnd}/></Fact></dl></section>
    <section className={s.panel}><h2>Calculation</h2><dl className={s.facts}><Fact name="Metric">{item.metric}</Fact><Fact name="Source">{label(item.source)}</Fact>
      <Fact name="Actual">{item.actual ?? "Not measured"}</Fact><Fact name="Eligibility minimum">{item.threshold}</Fact>
      {item.target?.min != null && <Fact name="Target minimum">{item.target.min}</Fact>}
      {item.target?.max != null && <Fact name="Target maximum">{item.target.max}</Fact>}
      {item.target?.attentionMin != null && <Fact name="Attention minimum">{item.target.attentionMin}</Fact>}
      {item.target?.attentionMax != null && <Fact name="Attention maximum">{item.target.attentionMax}</Fact>}
      <Fact name="Rounding">{label(item.rounding)}</Fact><Fact name="Recorded"><Stamp date={item.calculatedAt}/></Fact></dl>
      <p>{item.calculation}</p></section>
    <section className={s.panel}><h2>Configured rule</h2><dl className={s.facts}><Fact name="Rule type">{label(item.rule.type)}</Fact><RuleDetails rule={item.rule} code={item.currency}/></dl></section>
    <section className={s.panel}><h2>Supporting evidence</h2><p>{item.evidenceCount} recorded {item.evidenceCount === 1 ? "source" : "sources"}{item.sampled && " · Sample shown"}</p>
      {item.evidence.length > 0 && <ul>{item.evidence.map(e => <li key={e.type + e.id}>
        {e.type === "TASK" && taskHref
          ? <Anchor href={taskHref(e.id)}>View completed task · <code className={f.reference}>{e.id}</code></Anchor>
          : <>{e.type} · <code className={f.reference}>{e.id}</code></>}
      </li>)}</ul>}
      {admission && <Anchor href={admission}>View source admission</Anchor>}</section>{actions}</>;
}

export function StatementDetail({ item, back, value, href, base }: { item: Statement | null; back: ReactNode; value: Value; href: Href; base: string }) {
  if (!item) return <>{back}<Empty title="Choose a statement">Open an issued statement to see its period and entries.</Empty></>;
  const term=(value("lineSearch") ?? "").trim().toLowerCase();
  const lines=item.lines.filter(l=>[l.type,l.description,l.ledgerId].some(v=>v.toLowerCase().includes(term)));
  const pages=Math.max(1,Math.ceil(lines.length/20)), number=Number(value("linePage"));
  const page=Number.isSafeInteger(number) ? Math.max(1,Math.min(pages,number)) : 1;
  return <>{back}<section className={s.panel + " " + f.balance}><div className={s.titleRow}><h2>Statement total</h2><Badge value={item.status}/></div>
    <strong className={f.amount}>{money(item.amountMinor,item.currency)}</strong><dl className={s.facts}><Fact name="Statement reference"><code>{item.id}</code></Fact>
      <Fact name="Settlement period"><Period start={item.periodStart} end={item.periodEnd}/></Fact>{item.approvedAt && <Fact name="Settlement approved"><Stamp date={item.approvedAt}/></Fact>}
      <Fact name="Payout status"><Badge value={item.payoutStatus}/></Fact>{item.transferredMinor != null && <Fact name="Verified transfer">{money(item.transferredMinor,item.currency)}</Fact>}
      <Fact name="Deductions">{label(item.deductions)}</Fact></dl>
    <div className={f.primary}><StatementDownload filename={"nicejobs-statement-"+item.id+".csv"} rows={[["Statement","Ledger entry","Type","Currency","Amount (minor units)","Description"],...item.lines.map(l=>[item.id,l.ledgerId,l.type,item.currency,l.amountMinor,l.description])]}/></div></section>
    <section className={s.group}><h2>Statement entries</h2>
      {item.lines.length>0 && <Form method="get" action={base} className={s.filters}><FilterFields value={value} names={["view","statementId","companyId","divisionId","assignmentId","policyVersionId","fromRecords"]}/>
        <TextField label="Find an entry by description, type or reference" name="lineSearch" maxLength={200} defaultValue={value("lineSearch")}/>
        <div className={s.actions}><Button type="submit">Search entries</Button>{term && <Anchor href={href({lineSearch:undefined,linePage:undefined})}>Clear search</Anchor>}</div></Form>}
      {lines.length ? <RecordsTable className={f.records} label="Statement entries" columns={["Ledger entry","Amount","Source reference"]} rows={lines.slice((page-1)*20,page*20).map(line=>({
        key:line.id,cells:[<div key="type"><b>{label(line.type)}</b><p>{line.description}</p></div>,money(line.amountMinor,item.currency),<code key="id">{line.ledgerId}</code>]
      }))}/> : <Empty title={term ? "No matching entries" : "No statement entries"}>{term ? "Try another description or clear the search." : "This statement contains no recorded lines."}</Empty>}
      {pages>1 && <nav aria-label="Statement pages" className={s.pager}>{page>1 && <Anchor href={href({linePage:String(page-1)})}>Previous page</Anchor>}
        <span>Page {page} of {pages}</span>{page<pages && <Anchor href={href({linePage:String(page+1)})}>Next page</Anchor>}</nav>}
    </section></>;
}

export function PayoutList({ rows, filters, context, href, drill, value, verify, management, statements }: {
  rows: Awaited<ReturnType<typeof financeService.records>>; filters: ReactNode; context: ReactNode; href: Href; drill: Href; value: Value;
  verify: (row: FinanceRecord) => ReactNode; management: boolean; statements: boolean;
}) {
  return <>{context}{rows.records.length > 0 && <dl className={s.metrics} aria-label="Payouts on this page">
    <Fact name="Awaiting evidence on this page">{rows.records.filter(r=>r.status==="PROVIDER_NOT_CONFIGURED").length}</Fact>
    <Fact name="Verified payments on this page">{rows.records.filter(r=>r.status==="PAID").length}</Fact></dl>}{filters}
    {rows.records.map(row => <article className={s.panel} key={row.id}><div className={s.titleRow}><h2>{row.name}</h2><Badge value={row.status}/></div>
      <div className={f.balance}><strong className={f.amount}>{money(row.amountMinor,row.currency)}</strong></div><p>{row.detail}</p>
      <p className={s.secondary}>Payout reference · <code>{row.id}</code></p>
      <div className={s.actions}>{row.statementId && statements && <Anchor href={drill({view:management?"finance-statement":"worker-statement",statementId:row.statementId})}>View statement</Anchor>}
        {row.walletId && <Anchor href={drill({view:management?"finance-wallets":"worker-wallet",walletId:row.walletId})}>Open wallet history</Anchor>}</div>
      {management && row.status !== "PAID" && row.capabilities.includes("reconcile") && <Disclosure title="Verify completed bank transfer">{verify(row)}</Disclosure>}
    </article>)}
    {!rows.records.length && <Empty title={value("search") || value("status") ? "No matching payouts" : value("cursor") ? "End of the payout list" : "No payouts in this view"}>
      {value("search") || value("status") ? "Change the search or status to see other records." : value("cursor") ? "Return to the first page to review earlier payouts." : "Payout requests and verified transfers will appear here when recorded."}</Empty>}
    <Pager href={href} cursor={value("cursor")} next={rows.nextCursor} name="Payout pages"/></>;
}
