import { formatJobBonus } from "@client/lib/posting-terms";
import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { ArrowLeft, ChartNoAxesCombined, ClipboardCheck, FilePlus2, FileText, Wallet } from "lucide-react";
import { niceJobsControlGroups, niceJobsControlHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { Badge, IncentiveDetail, PayoutList, Stamp, StatementDetail, WalletScreen } from "./finance-record-screens";
import styles from "@client/app/app/nicejobs/enrollments.module.css";
import activity from "@client/app/app/nicejobs/worker-activity.module.css";
import finance from "@client/app/app/nicejobs/finance-records.module.css";
import { Feedback } from "@client/components/ui/feedback";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { RecordsTable } from "@client/components/ui/records-table";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { Button } from "@client/components/ui/primitives";
import { Anchor, Link } from "@client/components/ui/navigation";
import { ParticipantNav } from "@client/app/app/nicejobs/participant-nav";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { financeService } from "@server/services/nicejobs/finance";
import { financeKinds } from "@server/services/nicejobs/finance-input";
import { pendingEarningFilter, pendingAdjustmentFilter, pendingSettlementFilter } from "@server/services/nicejobs/finance-attention";
import { launchOpportunities } from "@server/services/nicejobs/in-house-opportunity";
import { currency, formatMinor } from "@server/services/nicejobs/money";
import { LeadCommand, type LeadField } from "@client/app/app/nicejobs/lead-form";
import { FinancePolicyEditor } from "@client/app/app/nicejobs/finance-policy-form";
import { FinanceAdjustmentForm } from "@client/app/app/nicejobs/finance-adjustment-form";
export const financeViews = ["worker-wallet", "worker-incentives", "worker-statements", "worker-payouts", "worker-incentive-detail", "finance-incentive-detail", "worker-statement", "finance-statement", "finance-wallets", ...financeKinds.map(k => "finance-" + k)];
const redesigned = ["worker-wallet", "worker-incentive-detail", "finance-incentive-detail", "worker-statement", "finance-statement", "worker-payouts", "finance-payouts"];
const locationFields = ["view", "companyId", "divisionId", "assignmentId", "policyVersionId", "walletId", "entryId", "month", "earningId", "statementId", "ledgerType", "search", "status", "cursor", "linePage", "lineSearch", "fromRecords"];
const walletSections = [["worker-wallet", "Wallet"], ["worker-incentives", "Incentives"], ["worker-statements", "Statements"], ["worker-payouts", "Payout status"]] as const;
const financeSections = [
  ["active-workforce", "Workforce"], ["finance-wallets", "Wallets"], ["finance-policies", "Policies"],
  ["finance-incentives", "Incentives"], ["finance-adjustments", "Adjustments"], ["finance-settlements", "Settlements"],
  ["finance-statements", "Statements"], ["finance-payouts", "Payouts"], ["finance-exceptions", "Exceptions"],
] as const;
const financeDescriptions: Record<string, string> = {
  "finance-policies": "Manage how each job earns incentives, from the first draft to the published rule.",
  "finance-incentives": "Review calculated earnings, check supporting evidence and post approved incentives.",
  "finance-adjustments": "Review proposed wallet corrections and post approved changes.",
  "finance-settlements": "Review settlement periods, generate statements and track approvals.",
  "finance-statements": "Review settlement statements and their supporting ledger entries.",
  "finance-exceptions": "Find wallets with reconciliation issues and review the underlying transactions.",
  "finance-wallets": "Review balances and transactions for each participant.",
};
const recordDirectories: Record<string, { label: string; empty: string; description: string }> = {
  "finance-incentives": { label: "Incentives", empty: "No incentives yet", description: "Calculated earnings appear here for review and posting." },
  "finance-adjustments": { label: "Wallet corrections", empty: "No wallet corrections yet", description: "Proposed adjustments and reversals appear here for review." },
  "finance-settlements": { label: "Settlement periods", empty: "No settlement periods yet", description: "Settlement periods appear here once created." },
  "finance-statements": { label: "Statements", empty: "No statements yet", description: "Statements appear here when generated for a settlement period." },
  "finance-exceptions": { label: "Reconciliation issues", empty: "No reconciliation issues", description: "Wallets with reconciliation issues appear here for investigation." },
};
const attentionQueues: Record<string, { description: string; statuses: string[] }> = {
  "finance-incentives": { description: "Incentives awaiting approval or wallet posting", statuses: pendingEarningFilter.status.in },
  "finance-adjustments": { description: "Wallet adjustments awaiting approval or posting", statuses: pendingAdjustmentFilter.status.in },
  "finance-settlements": { description: "Settlements awaiting approval or posting", statuses: pendingSettlementFilter.status.in },
  "finance-payouts": { description: "Approved payout requests awaiting transfer evidence", statuses: ["PROVIDER_NOT_CONFIGURED"] },
  "finance-exceptions": { description: "Wallets whose latest reconciliation failed", statuses: [] },
};
export async function FinanceWorkspace({ userId, realm, base, query, adminViews }: { adminViews?: string[]; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => {
    const item = query[key];
    return typeof item === "string" && item.trim() ? item : undefined;
  };
  const view = value("view") ?? "worker-wallet", management = view.startsWith("finance-");
  const approvedPayoutsAt = view === "finance-payouts" ? value("approvedPayoutsAt") : undefined;
  const financeAttention = value("financeAttention");
  const incentiveLiabilities = value("incentiveLiabilities");
  const queue = financeAttention ? attentionQueues[view] : undefined;
  const queueFilterKeys = financeAttention ? ["financeAttention", "opportunity"] : incentiveLiabilities ? ["incentiveLiabilities", "opportunity"] : approvedPayoutsAt ? ["approvedPayoutsAt", "opportunity"] : [];
  const href = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const key of [...locationFields, ...(!changes.view || changes.view === view ? queueFilterKeys : [])]) {
      const v = value(key);
      if (v) params.set(key, v);
    }
    for (const [key, v] of Object.entries(changes)) {
      if (v) params.set(key, v);
      else params.delete(key);
    }
    return base + "?" + params;
  };
  const drill = (fields: Record<string, string | undefined>) => {
    const target = new URLSearchParams();
    for (const [key, v] of Object.entries({ companyId: value("companyId"), divisionId: value("divisionId"), assignmentId: value("assignmentId"), policyVersionId: value("policyVersionId"), ...fields })) {
      if (v) target.set(key, v);
    }
    const previous = href({}).split("?")[1];
    target.set("fromRecords", previous.length <= 3000 ? previous : href({ fromRecords: undefined }).split("?")[1]);
    return base + "?" + target;
  };
  // Restore only known finance views and fields on the current role's workspace.
  const previous = new URLSearchParams(value("fromRecords")?.slice(0, 6000));
  const previousView = previous.get("view") ?? "";
  const canReturn = financeViews.includes(previousView) && previousView.startsWith(management ? "finance-" : "worker-")
    && ["companyId", "divisionId"].every(key => (previous.get(key) ?? undefined) === value(key));
  const restored = new URLSearchParams();
  if (canReturn) for (const key of [...locationFields, "financeAttention", "incentiveLiabilities", "approvedPayoutsAt", "opportunity"]) {
    const v = previous.get(key);
    if (v) restored.set(key, v);
  }
  const rootHref = (destination: string) => {
    const params = new URLSearchParams({ view: destination });
    for (const key of ["companyId", "divisionId", "assignmentId", "policyVersionId"]) {
      const v = value(key);
      if (v) params.set(key, v);
    }
    return base + "?" + params;
  };
  const back = (destination: string, defaultLabel: string) => {
    if (!canReturn) return <Anchor href={rootHref(destination)}>{defaultLabel}</Anchor>;
    let text = defaultLabel;
    if (previousView.endsWith("payouts")) text = "Back to payouts";
    if (previousView === "worker-wallet" || previousView === "finance-wallets") {
      text = previous.has("walletId") ? "Back to wallet transactions" : "Back to wallets";
    }
    return <Anchor href={base + "?" + restored}>{text}</Anchor>;
  };
  const money = (amount: string | null | undefined, code?: string) => amount == null ? "Not payable / unavailable" : formatMinor(amount, currency.parse(code));
  const reason: LeadField = { name: "reason", label: "Reason", type: "textarea", required: true };
  const command = (operation: string, label: string, data: Record<string, unknown>, fields: LeadField[] = [reason]) => <LeadCommand realm={realm} actionType="FINANCE" command={{ operation, idempotencyKey: randomUUID(), ...data }} label={label} fields={fields} />;
  const rawTitle = view === "worker-wallet" ? "Your wallet" : view.replace(/^(worker|finance)-/, "").replaceAll("-", " ");
  const adminFinance = management && realm === "jobs" && value("control") === "boss";
  const adminLabel = adminFinance ? niceJobsControlGroups.flatMap(group => group.entries.map(([key, label]) => ({ key, label }))).find(entry => entry.key === view)?.label : undefined;
  const title = incentiveLiabilities ? "Incentive liabilities" : adminLabel ?? rawTitle[0].toUpperCase() + rawTitle.slice(1);
  try {
    if (financeAttention && !queue) throw new AccessError("Finance attention queue unavailable");
    if (financeAttention && value("approvedPayoutsAt")) throw new NiceJobsError("Choose either the live queue or the dated payout view");
    if (incentiveLiabilities && (view !== "finance-wallets" || incentiveLiabilities !== "1" || financeAttention || value("approvedPayoutsAt") || value("walletId"))) throw new NiceJobsError("Open incentive liabilities from the management wallet list");
    const input = { management, ...(financeAttention && { financeAttention }), ...(approvedPayoutsAt && { approvedPayoutsAt }), ...((approvedPayoutsAt || financeAttention || incentiveLiabilities) && { opportunity: value("opportunity") }), entryId:value("entryId"),month:value("month"), companyId: value("companyId"), divisionId: value("divisionId"), assignmentId: value("assignmentId"), policyVersionId: value("policyVersionId"), search: value("search") ?? "", status: value("status"), ledgerType: value("ledgerType"), after: value("cursor") };
    const walletView = view.endsWith("wallet") || view.endsWith("wallets");
    const liabilities = incentiveLiabilities ? await financeService.list(userId, { ...input, incentiveLiabilities: "1" }) : null;
    const wallets = walletView && !incentiveLiabilities ? await financeService.list(userId, input) : null;
    const wallet = walletView && value("walletId") ? await financeService.wallet(userId, value("walletId")!, input) : null;
    const detailView = view.endsWith("incentive-detail") || view.endsWith("-statement");
    const records = !walletView && !detailView ? await financeService.records(userId, view.replace(/^(worker|finance)-/, "") as typeof financeKinds[number], input) : null;
    const explanation = view.endsWith("incentive-detail") && value("earningId") ? await financeService.explanation(userId, value("earningId")!, undefined, !management) : null;
    const taskSource = adminFinance && adminViews?.includes("performance") ? explanation?.taskSource : undefined;
    const taskHref = taskSource && ((evidenceId: string) => niceJobsControlHref(base, "performance-evidence", query)
      + "&" + new URLSearchParams({ ...taskSource, evidenceType: "TASK", evidenceId }));
    const statementDetail = view.endsWith("-statement") && value("statementId") ? await financeService.statementDetail(userId, value("statementId")!, undefined, !management) : null;
    const options = management ? await financeService.options(userId) : null;
    const sourceTemplate = options?.templates.find(t => t.id === value("sourceVersionId"));
    const policies = options?.policies.map(p => ({ id: p.id, name: p.name })) ?? [];
    const workerChoices = options?.assignments.map(a => ({ id: a.id, name: a.name })) ?? [];
    const walletChoices = options?.wallets.map(w => ({ id: w.id, name: (options.assignments.find(a => a.id === w.assignmentId)?.name ?? "Authorized worker") + " / " + w.currency })) ?? [];
    const sectionHref = (view: string) => href({ view, walletId: undefined, cursor: undefined, status: undefined });
    const activeSection = niceJobsSidebarView(view);
    const navigation = adminFinance && adminViews ? null : management ? <AdminTabNav aria-label="Financial workspace">{financeSections.map(([key, label]) =>
      <Link key={key} href={sectionHref(key)} aria-current={key === activeSection ? "page" : undefined}>{label}</Link>)}</AdminTabNav> : <ParticipantNav base={base} view={view} />;
    const policyDirectory = adminFinance && view === "finance-policies";
    const recordDirectory = adminFinance ? recordDirectories[view] : undefined;
    const canCreatePolicy = view === "finance-policies" && options && Object.values(options.capabilities).some(grants => grants.includes("policy.manage"));
    const editor = canCreatePolicy && <FinancePolicyEditor key={sourceTemplate?.id ?? "new"} realm={realm} options={options}
      initial={sourceTemplate ? { ...sourceTemplate.definition, sourceVersionId: sourceTemplate.id } : undefined}
      command={{ operation: "POLICY_CREATE", idempotencyKey: randomUUID() }}/>;
    if (policyDirectory && canCreatePolicy && (value("compose") === "policy" || sourceTemplate)) {
      const hasFramework = options.frameworks.some(framework => options.capabilities[framework.divisionId]?.includes("policy.manage"));
      return <section className={styles.page}>
        <Link className={finance.backLink} href={href({})}><ArrowLeft size={16} aria-hidden="true"/>Back to incentive rules</Link>
        <header className={styles.heading}><h1>{sourceTemplate ? "Create draft from " + sourceTemplate.name : "Create incentive policy"}</h1>
          <p>{sourceTemplate ? "Review the copied rule and approval settings before saving the new draft." : "Choose a job framework, define its earning rule and set the approvals for payment."}</p></header>
        {hasFramework ? <div className={finance.editor}>{editor}</div> :
          <div className={styles.panel}><h2>A published performance framework is required</h2>
            <p>Once a framework is available for a job you manage, you can set its incentive rule here.</p>
            {adminViews?.includes("performance") && <Link href={niceJobsControlHref(base, "performance-frameworks", query)}>View performance frameworks</Link>}
          </div>}
      </section>;
    }
    const payoutContext = <>
      {approvedPayoutsAt && <p>Approved payout requests · {launchOpportunities.find(item => item.code === value("opportunity"))?.name ?? "All opportunities"} · Through {new Date(approvedPayoutsAt).toISOString().slice(0, 16).replace("T", " ")} UTC. <Anchor href={href({ approvedPayoutsAt: undefined, opportunity: undefined, status: undefined, cursor: undefined })}>View all payouts</Anchor></p>}
      {queue && <p>Live finance queue · {queue.description} · {launchOpportunities.find(item => item.code === value("opportunity"))?.name ?? "All opportunities"}. <Anchor href={href({ financeAttention: undefined, opportunity: undefined, status: undefined, cursor: undefined })}>Clear queue filter</Anchor></p>}
    </>;
    const walletDirectory = realm === "jobs" && view === "finance-wallets" && !liabilities && !value("walletId");
    const hasFilters = Boolean(value("search") || value("status") || (management && value("divisionId")));
    const clearFilters = href({ search: undefined, status: undefined, cursor: undefined, ...(management && { divisionId: undefined }) });
    const filterTitle = walletDirectory ? "Find wallets" : policyDirectory ? "Filter policies" : "Find financial records";
    const statuses = queue ? queue.statuses : walletView ? ["OPEN"]
      : view.endsWith("policies") ? ["DRAFT", "REVIEW", "PUBLISHED", "ARCHIVED"]
      : view.endsWith("payouts") ? ["PROVIDER_NOT_CONFIGURED", "PAID"]
      : view.endsWith("statements") ? ["REVIEW", "APPROVED", "VOIDED"]
      : view.endsWith("settlements") ? ["OPEN", "REVIEW", "APPROVAL_GRANTED", "APPROVED", "REJECTED", "CANCELLED", "EXPIRED", "CLOSED"]
      : ["DRAFT", "CALCULATED", "UNDER_REVIEW", "APPROVED", "REJECTED", "POSTED", "VOIDED", "CANCELLED", "EXPIRED"];
    const statusChoices = statuses.map(status => ({
      value: status, label: status === "PROVIDER_NOT_CONFIGURED" ? "Awaiting transfer evidence"
        : status === "PAID" ? "Verified payment" : status[0] + status.slice(1).toLowerCase().replaceAll("_", " "),
    }));
    const divisions = options?.divisions.map(division => ({value: division.id, label: division.name})) ?? [];
    const selectedDivision = value("divisionId");
    if ((queue || liabilities) && selectedDivision && !divisions.some(division => division.value === selectedDivision)) {
      divisions.push({value: selectedDivision, label: "Selected division"});
    }
    const retainedFilters = ["companyId", "walletId", "policyVersionId", "assignmentId", ...(!management ? ["divisionId"] : []), ...queueFilterKeys];
    const searchLabel = policyDirectory || view === "finance-settlements" ? "Policy name"
      : walletDirectory || redesigned.includes(view) ? "Participant name" : "Find records";
    const filters = !detailView && <AdminDirectoryFilters title={filterTitle} active={hasFilters}>
      <Form method="get" className={styles.filters} action={base}>
        <HiddenField name="view" value={view}/>
        {retainedFilters.map(key => value(key) && <HiddenField key={key} name={key} value={value(key)}/>)}
        {management && options && <ChoiceField name="divisionId" defaultValue={selectedDivision ?? ""} label="Division"
          options={[{value: "", label: "All authorized"}, ...divisions]}/>}
        <TextField name="search" defaultValue={value("search")} maxLength={200} label={searchLabel}/>
        {!view.endsWith("exceptions") && <ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
          options={[{value: "", label: "All"}, ...statusChoices]}/>}
        <div className={finance.filterActions}>
          <Button type="submit" color="primary" className="button">Apply filters</Button>
          {hasFilters && <Anchor href={clearFilters}>Clear filters</Anchor>}
        </div>
      </Form>
    </AdminDirectoryFilters>;
    if (walletDirectory && wallets) {
      const canOpen = options && Object.values(options.capabilities).some(c => c.includes("wallet.open"));
      return <section className={[styles.page, finance.page, finance.directory].join(" ")}>
        <header className={styles.heading}><h1>Wallets</h1><p>Review participant balances, available funds and verified payments.</p></header>
        {navigation}{canReturn && back("finance-wallets", "Back to wallets")}
        {canOpen && <Disclosure title="Open an employee wallet" icon={<Wallet size={18} aria-hidden="true"/>}>
          {workerChoices.length && policies.length ? <><p>Choose a worker assignment that has met the readiness requirements and its published currency policy.</p>
            {command("WALLET_OPEN", "Open wallet", {}, [{ name: "assignmentId", label: "Worker assignment", type: "select", choices: workerChoices, required: true },
              { name: "policyVersionId", label: "Published currency policy", type: "select", choices: policies, required: true }, reason])}</>
            : <p>{!workerChoices.length && "A worker assignment is required. "}{!policies.length && "A published currency policy is required."}</p>}
        </Disclosure>}
        <section className={finance.directoryPanel} aria-label="Wallet directory">{filters}
          {wallets.records.length ? <>
            <div className={finance.walletListHeading}><h2>Participant balances</h2><p>{wallets.records.length} {wallets.records.length === 1 ? "wallet" : "wallets"} on this page</p></div>
            <RecordsTable className={finance.records} label="Participant wallet balances" columns={["Participant", "Available posted funds", "Paid earnings", "Balance breakdown"]}
              rows={wallets.records.map(w => ({key: w.id, cells: [
                <div><Link href={drill({view, walletId: w.id, cursor: undefined, status: undefined})}>{w.employee}</Link><small>{w.division} · {w.currency}</small></div>,
                <strong>{money(w.availableMinor, w.currency)}</strong>, money(w.paidMinor, w.currency),
                <details><summary>View amounts</summary><dl className={finance.walletAmounts}>{[
                  ["Verified posted balance", w.postedMinor], ["Pending incentives (unposted)", w.pendingMinor], ["Approved, awaiting posting", w.approvedMinor],
                  ["Reserved for review", w.reservedMinor], ["Reserved for payout", w.reservedForPayoutMinor],
                ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{money(amount, w.currency)}</dd></div>)}</dl></details>,
              ] }))}/>
          </> : <div className={finance.walletEmpty} role="status"><Wallet size={26} aria-hidden="true"/><h2>{hasFilters || value("cursor") || value("assignmentId") || value("policyVersionId") ? "No matching wallets" : "No wallets yet"}</h2>
            <p>{hasFilters ? "Try another participant name or change the filters." : "Wallet balances appear here once an employee wallet has been opened in your scope."}</p></div>}
          {(wallets.nextCursor || value("cursor")) && <nav className={styles.pager} aria-label="Wallet pages">
            {value("cursor") && <Link href={href({cursor: undefined})}>First page</Link>}{wallets.nextCursor && <Link href={href({cursor: wallets.nextCursor})}>Next wallets</Link>}</nav>}
        </section>
      </section>;
    }
    if (redesigned.includes(view)) {
      const heading = view === "worker-wallet" ? "Your wallet" : detailView ? view.endsWith("incentive-detail") ? "Incentive detail" : "Statement detail" : management ? adminLabel ?? "Payouts" : "My payouts";
      const context = view === "worker-wallet" ? "Available funds, pending incentives and payments for your authorized wallets."
        : view.endsWith("incentive-detail") ? "Review the recorded amount, policy and supporting evidence."
        : detailView ? "Review the issued settlement and download its original ledger entries."
        : "Track recorded requests and independently verified payments.";
      const activeWalletTab = view === "worker-incentive-detail" ? "worker-incentives" : view === "worker-statement" ? "worker-statements" : view;
      return <section className={[styles.page, activity.surface, finance.page].join(" ")}>
        <header className={styles.heading}><h1>{heading}</h1><p>{context}</p></header>
        {navigation}
        {!management && <nav className={activity.toolbar} aria-label="Wallet records">{walletSections.map(([key, label])=>
          <Anchor key={key} href={rootHref(key)} aria-current={activeWalletTab===key ? "page" : undefined}>{label}</Anchor>)}</nav>}
        {view === "worker-wallet" && wallets && <WalletScreen {...{wallets,wallet,href,drill,value,filters,base}} back={value("entryId") ?
          <Anchor href={href({entryId:undefined})}>Back to transaction history</Anchor> : back("worker-wallet","Back to wallets")}/>}
        {view.endsWith("incentive-detail") && <IncentiveDetail item={explanation} taskHref={taskHref} back={back(management ? "finance-incentives" : "worker-incentives", "Back to incentives")}
          admission={!management && explanation?.admissionId ? base+"?"+new URLSearchParams({view:"admission-tracker",opportunity:explanation.assignmentId,admissionId:explanation.admissionId}) : undefined}
          actions={management && explanation?.rule.type === "MONTHLY_CUMULATIVE" && options && <>
            {explanation.status === "POSTED" && Object.values(options.capabilities).some(c=>c.includes("wallet.adjust")) &&
              <section className={styles.panel}><h2>Monthly reconciliation</h2>{command("MONTHLY_RECONCILE","Recalculate monthly entitlement",{earningId:explanation.id})}</section>}
            {["APPROVED","CALCULATED","VOIDED"].includes(explanation.status) && Object.values(options.capabilities).some(c=>c.includes("calculate")) &&
              <section className={styles.panel}><h2>Monthly pricing review</h2>{command("EARNING_REPRICE","Reprice against posted balance",{earningId:explanation.id,revision:explanation.revision})}</section>}
          </>}/>}
        {view.endsWith("-statement") && <StatementDetail item={statementDetail} back={back(management ? "finance-statements" : "worker-statements","Back to statements")} {...{value,href,base}}/>}
        {view.endsWith("payouts") && records && <PayoutList rows={records} context={payoutContext} {...{filters,href,drill,value,management}} statements={!management || Boolean(adminViews?.includes("finance-statements"))}
          verify={r=>command("VERIFY_PAYOUT", "Verify completed bank transfer", { statementId: r.statementId }, [
          { name: "transferReference", label: "Bank transfer reference", required: true, minLength: 4, maxLength: 120 }, { name: "currency", label: "Currency on bank evidence (3-letter code)", required: true, maxLength: 3, pattern: currency.options.join("|") },
          { name: "amountMinor", label: "Amount on bank evidence in minor units (paise for INR)", required: true, pattern: "0|[1-9][0-9]{0,12}", maxLength: 13 }, { name: "reason", label: "Payment evidence reference", required: true, maxLength: 2000 }
        ])}/>}
      </section>;
    }
    const recordCards = records?.records.map(r => <article key={r.id} className={styles.panel}>
      {adminFinance ? <header className={finance.recordHeading}>
        <h2>{r.name}</h2><div className={styles.titleRow}><Badge value={r.status}/>{r.currency && <span>{r.currency}</span>}</div>
      </header> : <><h2>{r.name}</h2><div className={styles.titleRow}><span className={finance.badge} data-status={r.status}>{r.status.replaceAll("_", " ")}</span>{r.currency && <span>{r.currency}</span>}</div></>}{r.amountMinor !== undefined && <strong className={finance.amount}>{money(r.amountMinor, r.currency)}</strong>}{r.periodStart && (adminFinance ? <p>
        <Stamp date={r.periodStart}/>
        {r.periodEnd && <> to <Stamp date={r.periodEnd}/> (end exclusive)</>}
      </p> : <p>{r.periodStart.toISOString()} to {r.periodEnd?.toISOString()} (end exclusive)</p>)}{r.detail && <p>{r.detail}</p>}{r.privateNote && <p>Private management note: {r.privateNote}</p>}{view.endsWith("incentives") && <Link href={drill({ view: management ? "finance-incentive-detail" : "worker-incentive-detail", earningId: r.id })}>Calculation and evidence</Link>}{view.endsWith("statements") && <Link href={drill({ view: management ? "finance-statement" : "worker-statement", statementId: r.id })}>Statement detail</Link>}{r.walletId && <Link href={href({ view: management ? "finance-wallets" : "worker-wallet", walletId: r.walletId, cursor: undefined, status: undefined })}>Open wallet history</Link>}
        {r.definition && <Disclosure title="Configured policy"><p>{r.definition.rule.type.replaceAll("_", " ")} / {r.definition.rounding} / Effective {r.definition.effectiveAt}</p><p>Metric: {r.definition.metricKey} / Minimum actual: {r.definition.eligibility.minimumActual}</p>{r.capabilities.includes("policy.manage") && r.status === "DRAFT" && options && <FinancePolicyEditor realm={realm} options={options} initial={r.definition} command={{ operation: "POLICY_EDIT", versionId: r.id, revision: r.revision, idempotencyKey: randomUUID() }} />}</Disclosure>}
        {view === "finance-policies" && <>{canCreatePolicy && options?.templates.some(t => t.id === r.id) && <Link href={href({ sourceVersionId: r.id })}>Use as starting draft for another job</Link>}{r.status === "DRAFT" && r.capabilities.includes("policy.manage") && command("POLICY_SUBMIT", "Submit policy for review", { versionId: r.id, revision: r.revision })}{r.status === "REVIEW" && r.capabilities.includes("policy.review") && command("POLICY_REVIEW", "Record independent policy review", { versionId: r.id, revision: r.revision })}{r.status === "REVIEW" && r.capabilities.includes("policy.publish") && command("POLICY_PUBLISH", "Publish reviewed policy", { versionId: r.id, revision: r.revision })}{r.status === "PUBLISHED" && r.capabilities.includes("policy.manage") && <>{command("POLICY_VERSION", "Create next draft version", { versionId: r.id, revision: r.revision })}{command("POLICY_ARCHIVE", "Archive policy", { versionId: r.id, revision: r.revision })}</>}</>}
        {view === "finance-incentives" && <>{r.status === "CALCULATED" && r.capabilities.includes("calculate") && command("EARNING_SUBMIT", "Request incentive approval", { earningId: r.id, revision: r.revision })}{r.status === "APPROVED" && r.capabilities.includes("wallet.post") && command("EARNING_POST", "Post approved incentive", { earningId: r.id, revision: r.revision })}</>}
        {view === "finance-adjustments" && <>{r.status === "DRAFT" && r.capabilities.includes("wallet.adjust") && command("ADJUSTMENT_SUBMIT", "Request adjustment approval", { adjustmentId: r.id, revision: r.revision })}{r.status === "APPROVED" && r.capabilities.includes("wallet.post") && command("ADJUSTMENT_POST", "Post approved adjustment", { adjustmentId: r.id, revision: r.revision })}</>}
        {view === "finance-settlements" && r.capabilities.includes("settlement.create") && <>{r.status === "OPEN" && <>{command("STATEMENT_GENERATE", "Generate wallet statement", { periodId: r.id, revision: r.revision }, [{ name: "walletId", label: "Wallet", type: "select", choices: walletChoices, required: true }, reason])}{command("SETTLEMENT_SUBMIT", "Request settlement approval", { periodId: r.id, revision: r.revision })}</>}{r.status === "APPROVAL_GRANTED" && command("SETTLEMENT_POST", "Post approved settlement", { periodId: r.id, revision: r.revision })}{["OPEN", "REVIEW", "REJECTED"].includes(r.status) && command("SETTLEMENT_CANCEL", "Cancel unposted settlement", { periodId: r.id, revision: r.revision })}{r.status === "APPROVED" && command("SETTLEMENT_CLOSE", "Close settlement administration", { periodId: r.id, revision: r.revision })}</>}
        {view === "finance-statements" && r.status === "APPROVED" && r.capabilities.includes("payout.request") && command("PAYOUT_REQUEST", "Record internal payout intent", { statementId: r.id })}
        {r.approvals && <Disclosure title="Human decision history">{r.approvals.map(a => <div key={a.id}><p>{a.name} / {a.status} / {a.comment}</p>{a.canDecide && <>{command("DECIDE", "Approve", { requestId: r.requestId, approvalId: a.id, decision: "APPROVED" })}{command("DECIDE", "Reject", { requestId: r.requestId, approvalId: a.id, decision: "REJECTED" })}</>}</div>)}</Disclosure>}
      </article>);
    return <section className={[styles.page, adminFinance ? "" : activity.surface, finance.page].join(" ")}>
      <header className={finance.pageHeading}><div><h1>{title}</h1>{!liabilities && <p>{(adminFinance && financeDescriptions[view]) || "Paid earnings appear after an independent reviewer confirms the transfer evidence."}</p>}</div>
        {policyDirectory && canCreatePolicy && <Link href={href({compose: "policy"})} className={finance.createPolicy}><FilePlus2 size={18} aria-hidden="true"/>Create incentive policy</Link>}
      </header>
      {navigation}{payoutContext}
      {liabilities && <p>{launchOpportunities.find(item => item.code === value("opportunity"))?.name ?? "All opportunities"} · Current outstanding incentives after wallet corrections and verified payments. <Link href={href({ incentiveLiabilities: undefined, opportunity: undefined, cursor: undefined })}>View all wallets</Link></p>}
      {!management && <nav className={activity.toolbar} aria-label="Wallet records">{walletSections.map(([key, label]) => <Link key={key} href={sectionHref(key)} aria-current={key === view ? "page" : undefined}>{label}</Link>)}</nav>}
      {records && view.endsWith("incentives") && <section className={styles.panel} aria-label="Incentive states"><h2>Incentive status</h2><p>Estimates are not earned. Calculated amounts await verification; approved amounts await posting. A posted wallet credit is earned, but it is not proof of payment.</p><div className="nj-table-scroll"><RecordsTable className={finance.records} label="Incentive states" columns={["State", "Records", "Amount"]}
      rows={records.incentiveTotals.map(row => ({ key: row.status + row.currency, cells: [row.status === "CALCULATED" ? "Estimated, pending verification" : row.status === "UNDER_REVIEW" ? "Pending human approval" : row.status === "APPROVED" ? "Approved, awaiting wallet posting" : row.status === "POSTED" ? "Posted in wallet, payment unconfirmed" : row.status === "VOIDED" || row.status === "REJECTED" ? "Not payable" : row.status.replaceAll("_", " "), row.count, row.amountMinor == null ? "Not available" : money(row.amountMinor, row.currency)] }))} /></div><p>Paid: not verified by a payout provider. Reversals: review wallet transaction history. Neither is inferred from approval alone.</p></section>}
      {!policyDirectory && !recordDirectory && filters}
      {view === "finance-wallets" && canReturn && back("finance-wallets", "Back to wallets")}
      {liabilities && <><div className="nj-table-scroll"><RecordsTable className={finance.records} label="Outstanding incentive liabilities by wallet" columns={["Worker", "Outstanding incentives", "Division"]}
        rows={liabilities.records.map(row => ({ key: row.id, cells: [
          <Link href={href({ incentiveLiabilities: undefined, opportunity: undefined, walletId: row.id, status: undefined, cursor: undefined, search: undefined })}>{row.employee}</Link>,
          <strong>{money(row.outstandingMinor, row.currency)}</strong>, row.division,
        ] }))} /></div>{!liabilities.records.length && <p>No contributing wallets match these filters.</p>}
        {liabilities.nextCursor && <Link href={href({ cursor: liabilities.nextCursor })}>Next wallets</Link>}</>}
      {wallets && <><p>Verified posted balances include approved credits, corrections and settlement debits. Pending incentives are not posted earnings. Training levels never lock earned funds.</p><div className="nj-table-scroll"><RecordsTable className={finance.records} label="Wallet balances" columns={["Worker", "Currency", "Verified posted balance", "Pending incentives (unposted)", "Approved, awaiting posting", "Paid earnings", "Reserved for review", "Available posted funds", "Reserved for payout"]}
      rows={wallets.records.map(w => ({ key: w.id, cells: [<><Link href={href({ walletId: w.id, cursor: undefined, status: undefined })}>{w.employee}</Link><p>{w.division}</p></>, w.currency, money(w.postedMinor, w.currency), money(w.pendingMinor, w.currency), money(w.approvedMinor, w.currency), money(w.paidMinor, w.currency), money(w.reservedMinor, w.currency), money(w.availableMinor, w.currency), money(w.reservedForPayoutMinor, w.currency)] }))} /></div>{!wallets.records.length && <p>No authorized wallet has been opened. This is not a zero-balance account.</p>}{wallets.nextCursor && <Link href={href({ cursor: wallets.nextCursor })}>Next wallets</Link>}</>}
      {management && wallet?.jobBonus && !value("entryId") && <section className={styles.panel}><h2>Job bonus</h2>
        <p><strong>{wallet.jobBonus.title}</strong></p><p>{formatJobBonus(wallet.jobBonus)}</p>
        {wallet.jobBonus.status ? <p>Bonus status · {wallet.jobBonus.status.toLowerCase().replaceAll("_", " ")} · <Link href={drill({ view: "finance-adjustments", assignmentId: wallet.assignmentId, policyVersionId: undefined })}>View in Corrections</Link></p>
          : wallet.jobBonus.policies.length ? command("JOB_BONUS_CREATE", "Request bonus approval", { walletId: wallet.id }, [
            { name: "policyVersionId", label: "Bonus approval policy", type: "select", choices: wallet.jobBonus.policies, required: true },
            { ...reason, label: "How did the participant earn this bonus?" },
          ]) : <p>A published INR policy allowing wallet adjustments is required for this job.</p>}
      </section>}
      {wallet && <><h2>{value("entryId") ? "Transaction detail" : "Transaction history"}</h2>
      {value("entryId") ? <Link href={href({entryId:undefined})}>Back to transaction history</Link> : <><Link href={href({ walletId: undefined, cursor: undefined, status: undefined,month:undefined })}>Back to wallets</Link>
        <Form method="get" className="nj-filters"><HiddenField name="view" value={view}/><HiddenField name="walletId" value={wallet.id}/>
        <TextField name="month" type="month" label="Posting month" defaultValue={value("month")}/>
        <ChoiceField name="ledgerType" label="Entry type" defaultValue={value("ledgerType")??""} options={[{value:"",label:"All entries"},...["CREDIT","ADJUSTMENT","REVERSAL","SETTLEMENT"].map(value=>({value,label:value.toLowerCase()}))]}/>
        <Button type="submit">Apply transaction filters</Button><Link href={href({month:undefined,ledgerType:undefined,cursor:undefined})}>Clear</Link></Form></>}<div className="nj-table-scroll"><RecordsTable className={finance.records} label="Wallet entries" columns={["Entry", "Amount", "Recorded (UTC)"]}
      rows={wallet.ledger.map(l => ({ key: l.id, cells: [<>{l.type}<p>{l.description}</p><p>{l.status}</p><code>{l.id}</code>{!value("entryId") && <p><Link href={href({entryId:l.id,cursor:undefined})}>View transaction</Link></p>}<p>Policy: {l.earning?.policyVersion.policy.name ?? l.adjustment?.policyVersion.policy.name ?? l.statement?.period.policyVersion.policy.name ?? "Not applicable"}</p>{l.earningId && <Link href={drill({ view: management ? "finance-incentive-detail" : "worker-incentive-detail", earningId: l.earningId })}>Incentive source</Link>}{l.statementId && <Link href={drill({ view: management ? "finance-statement" : "worker-statement", statementId: l.statementId })}>Settlement source</Link>}</>, money(l.amountMinor, l.currency), l.createdAt.toISOString()] }))} /></div>{!wallet.ledger.length && <p>No posted transactions.</p>}{wallet.nextCursor && <Link href={href({ cursor: wallet.nextCursor })}>Next transactions</Link>}{management && wallet.canReconcile && command("RECONCILE", "Reconcile wallet", { walletId: wallet.id })}
      {management && wallet.canAdjust && options && <Disclosure title="Propose wallet adjustment"><FinanceAdjustmentForm realm={realm} walletId={wallet.id} currency={currency.parse(wallet.currency)} policies={policies} canPrivate={wallet.canPrivate} requestId={randomUUID()} /></Disclosure>}{management && wallet.canReverse && <Disclosure title="Propose reversal of an unreserved entry">{command("REVERSAL_CREATE", "Request reversal", {}, [{ name: "ledgerId", label: "Original ledger entry", type: "select", choices: wallet.ledger.filter(l => ["CREDIT", "ADJUSTMENT"].includes(l.type)).map(l => ({ id: l.id, name: l.description + " / " + money(l.amountMinor, l.currency) })), required: true }, { name: "policyVersionId", label: "Adjustment policy", type: "select", choices: policies, required: true }, reason])}</Disclosure>}</>}
      {records && (policyDirectory ? <section className={finance.policyLibrary} aria-labelledby="policy-library">
        <header><FileText size={20} aria-hidden="true"/><h2 id="policy-library">Policy library</h2></header>
        {filters}
        {records.records.length ? recordCards : <div className={finance.policyEmpty} role="status">
          <FileText size={26} aria-hidden="true"/><h3>{hasFilters || value("cursor") || value("policyVersionId") ? "No matching policies" : "No incentive policies yet"}</h3>
          <p>{hasFilters ? "Change the policy name, division or status to see other results." : value("cursor") || value("policyVersionId") ? "There are no policies in this selection." : "Drafts, rules in review and published policies will appear here."}</p>
        </div>}
        {(records.nextCursor || value("cursor")) && <nav className={styles.pager} aria-label="Policy pages">
          {value("cursor") && <Link href={href({cursor: undefined})}>First page</Link>}
          {records.nextCursor && <Link href={href({cursor: records.nextCursor})}>Next policies</Link>}
        </nav>}
      </section> : recordDirectory ? <section className={finance.recordDirectory} aria-label={recordDirectory.label}>
        {filters}
        {records.records.length ? recordCards : <div className={finance.policyEmpty} role="status">
          <FileText size={26} aria-hidden="true"/>
          <h2>{value("cursor") ? "No more records" : hasFilters || queue ? "No matching records" : recordDirectory.empty}</h2>
          <p>{value("cursor") ? "Return to the first page to see the latest records." : hasFilters ? "Try another search or clear the filters." : queue ? "There are no items awaiting this review." : recordDirectory.description}</p>
        </div>}
        {(records.nextCursor || value("cursor")) && <nav className={styles.pager} aria-label={recordDirectory.label + " pages"}>
          {value("cursor") && <Link href={href({cursor: undefined})}>First page</Link>}
          {records.nextCursor && <Link href={href({cursor: records.nextCursor})}>Next records</Link>}
        </nav>}
      </section> : <>{recordCards}{!records.records.length && <section className={styles.empty}><h2>No matching records</h2><p>{hasFilters ? "Try another search or clear the filters." : "Records will appear here when available in this workspace."}</p></section>}{records.nextCursor && <Link href={href({ cursor: records.nextCursor })}>Next records</Link>}</>)}
      {!policyDirectory && canCreatePolicy && <Disclosure icon={<FilePlus2 size={19} aria-hidden="true"/>} defaultOpen={!!sourceTemplate} title={sourceTemplate ? "Create draft from " + sourceTemplate.name : "Create incentive policy"}>{sourceTemplate && <p>Review the copied rule and approval settings before saving the new draft.</p>}{editor}</Disclosure>}
      {options && view === "finance-incentives" && Object.values(options.capabilities).some(c => c.includes("calculate")) && <Disclosure icon={<ChartNoAxesCombined size={19} aria-hidden="true"/>} title="Calculate from recorded performance">{command("CALCULATE", "Calculate incentive", {}, [{ name: "policyVersionId", label: "Published incentive policy", type: "select", choices: policies, required: true }, { name: "snapshotId", label: "Closed performance snapshot", type: "select", choices: options.snapshots.map(s => ({ id: s.id, name: (workerChoices.find(w => w.id === s.assignmentId)?.name ?? "Authorized worker") + " / " + s.periodStart.toISOString().slice(0, 10) })), required: true }, reason])}</Disclosure>}
      {options && view === "finance-incentives" && Object.values(options.capabilities).some(c => c.includes("calculate")) && <Disclosure icon={<ClipboardCheck size={19} aria-hidden="true"/>} title="Calculate from verified admission"><p>Admission and qualifying net payment must both be independently verified. The result remains pending until financial approval.</p>{command("CALCULATE_ADMISSION", "Calculate admission incentive", {}, [{ name: "policyVersionId", label: "Published admission incentive policy", type: "select", choices: options.policies.filter(p => p.ruleType === "ADMISSION_BONUS" || p.ruleType === "MARGINAL_MILESTONE").map(p => ({ id: p.id, name: p.name })), required: true }, { name: "admissionId", label: "Verified admission", type: "select", choices: options.admissions.map(a => ({ id: a.id, name: a.externalAdmissionId + " / " + (workerChoices.find(w => w.id === a.referral.assignmentId)?.name ?? "Authorized participant") })), required: true }, reason])}</Disclosure>}
      {options && view === "finance-wallets" && !liabilities && Object.values(options.capabilities).some(c => c.includes("wallet.open")) && <Disclosure title="Open readiness-backed employee wallet">{command("WALLET_OPEN", "Open wallet", {}, [{ name: "assignmentId", label: "Worker assignment", type: "select", choices: workerChoices, required: true }, { name: "policyVersionId", label: "Published currency policy", type: "select", choices: policies, required: true }, reason])}</Disclosure>}
      {options && view === "finance-settlements" && Object.values(options.capabilities).some(c => c.includes("settlement.create")) && <Disclosure title="Create settlement period">{command("SETTLEMENT_CREATE", "Create settlement period", {}, [{ name: "policyVersionId", label: "Published settlement policy", type: "select", choices: policies, required: true }, { name: "from", label: "Period start (UTC)", type: "datetime-local", required: true }, { name: "until", label: "Period end (UTC)", type: "datetime-local", required: true }, reason])}</Disclosure>}
    </section>;
  } catch (e) {
    if (e instanceof AccessError || e instanceof NiceJobsError || e instanceof ZodError) {
      return <section className={[styles.page, activity.surface].join(" ")}><header className={styles.heading}><h1>{title}</h1></header>
        <div className={styles.empty}><h2>Financial records unavailable</h2><Feedback tone="danger">{e instanceof NiceJobsError ? e.message : "This record or filter is unavailable in your current workspace."}</Feedback>
        <Anchor href={management ? base : rootHref("my-day")}>{management ? "Back to admin overview" : "Back to My Day"}</Anchor></div></section>;
    }
    throw e; }
}
