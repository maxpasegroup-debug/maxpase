import { ChevronDown } from "lucide-react";
import operations from "./admin-operations.module.css";
import panel from "@client/app/app/nicejobs/enrollments.module.css";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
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
import { performanceService as service } from "@server/services/nicejobs/performance";
import { formatUserTime } from "@client/lib/timezone";
import { LeadCommand } from "@client/app/app/nicejobs/lead-form";
import { PerformanceEditor } from "@client/app/app/nicejobs/performance-form";
import { PerformanceSnapshotForm } from "@client/app/app/nicejobs/performance-snapshot-form";
import { Badge, Stamp, PerformanceEvidence, PerformanceReport, RecordPage } from "./performance-records";
import { ImprovementPlan } from "./improvement-plan";
import { AdminImprovementPlans } from "./admin-improvement-plans";
import { Feedback } from "@client/components/ui/feedback";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";

export const performanceViews = ["worker-performance", "worker-performance-detail", "performance", "performance-detail", "performance-frameworks", "worker-pips", "worker-pip", "pips", "pip-detail", "worker-performance-evidence", "performance-evidence"];
export async function PerformanceWorkspace({ userId, realm, base, query, adminViews }: { adminViews?: string[]; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = value("view") ?? "worker-performance", management = !view.startsWith("worker-");
  const href = (changes: Record<string, string | undefined>) => { const q = new URLSearchParams(); for (const k of ["view", "workspaceId", "metricKey", "companyId", "divisionId", "jobId", "assignmentId", "frameworkVersionId", "snapshotId", "pipId", "search", "from", "until", "status", "pipStatus", "sort", "cursor", "reviewCursor", "evidenceType", "evidenceId"]) if (value(k)) q.set(k, value(k)!); for (const [k, v] of Object.entries(changes)) { if (v) q.set(k, v); else q.delete(k); } return base + "?" + q; };
  const cmd = (operation: string, data: Record<string, unknown> = {}) => ({ operation, idempotencyKey: randomUUID(), ...data });
  const reason = { name: "reason", label: "Reason", type: "textarea" as const, required: true };
  const command = (operation: string, label: string, data: Record<string, unknown>, fields?: Parameters<typeof LeadCommand>[0]["fields"]) => <LeadCommand realm={realm} actionType="PERFORMANCE" command={cmd(operation, data)} label={label} fields={fields} />;
  const title = view.includes("pip") ? "Improvement Plans" : view === "performance-frameworks" ? "Performance Frameworks" : management ? "Workforce Performance" : "My Performance";
  const isEvidence = view.endsWith("performance-evidence");
  const isReport = view.endsWith("performance-detail");
  const isPlan = view === "pip-detail" || view === "worker-pip";
  const reportList = management ? "performance" : "worker-performance";
  const planList = management ? "pips" : "worker-pips";
  const metricKey = value("metricKey");
  const backToReport = href({view:management?"performance-detail":"worker-performance-detail",evidenceId:undefined,evidenceType:undefined,metricKey:undefined})
    + (metricKey && /^[A-Z][A-Z0-9_]{0,49}$/.test(metricKey) ? "#"+metricKey : "");
  try {
    if (isEvidence) {
      const evidence = await service.evidence(userId,value("snapshotId") ?? "",{type:value("evidenceType"),id:value("evidenceId")},management);
      return <PerformanceEvidence evidence={evidence} back={backToReport}/>;
    }
    if ((isReport && !value("snapshotId")) || (isPlan && !value("pipId"))) throw new NiceJobsError("Select a record from the list.");
    const filters = Object.fromEntries(["companyId", "divisionId", "jobId", "assignmentId", "frameworkVersionId", "search", "from", "until", "status", "pipStatus", "sort"].flatMap(k => value(k) ? [[k, value(k)!]] : []));
    const options = management ? await service.options(userId, filters) : null;
    const list = ["performance", "worker-performance"].includes(view) ? await service.list(userId, { management, ...filters, ...(value("cursor") ? { after: value("cursor") } : {}) }) : null;
    let executive: Awaited<ReturnType<typeof service.executiveSummary>> | null = null; let executiveUnavailable = false; if (list && management && options?.canExecutive && filters.from && filters.until && !filters.assignmentId && !filters.search && !filters.status) { try { executive = await service.executiveSummary(userId, filters); } catch (error) { if (error instanceof AccessError || error instanceof NiceJobsError) executiveUnavailable = true; else throw error; } }
    const detail = isReport ? await service.detail(userId, value("snapshotId")!, management, value("reviewCursor")) : null;
    const plans = ["pips", "worker-pips"].includes(view) ? await service.pips(userId, { management, ...filters, ...(value("cursor") ? { after: value("cursor") } : {}) }) : null;
    const plan = isPlan ? await service.pipDetail(userId, value("pipId")!, management, value("reviewCursor")) : null;
    const evidence = detail || plan ? await service.evidenceOptions(userId, detail?.assignmentId ?? plan!.assignmentId, management) : null;
    const nav = [["performance", "Performance"], ["performance-frameworks", "Frameworks"], ["pips", "Improvement Plans"], ["active-workforce", "Workforce"]];
    const parent = isReport ? reportList : isPlan ? planList : view;
    const navigation = management && adminViews ? (
      adminViews.includes("performance") && (view === "performance-frameworks"
        ? <Link href={niceJobsControlHref(base, "performance", query)}>Back to performance</Link>
        : <Link href={niceJobsControlHref(base, "performance-frameworks", query)}>Frameworks</Link>)
    ) : management ? <AdminTabNav aria-label="Performance management">{nav.map(([key, name])=><Link key={key}
      href={href({view:key,snapshotId:undefined,pipId:undefined,cursor:undefined,reviewCursor:undefined,status:undefined,pipStatus:undefined,sort:undefined,metricKey:undefined})}
      aria-current={parent === key ? "page" : undefined}>{name}</Link>)}</AdminTabNav> : <>
      <ParticipantNav base={base} view={view} workspaceId={value("workspaceId")}/>
      <nav aria-label="Reports and improvement" className={layout.toolbar}>{[["worker-reports","Daily reports"],["worker-performance","Performance"],["worker-pips","Improvement plans"]].map(([key,name])=>
        <Anchor key={key} aria-current={parent===key ? "page" : undefined} href={base+"?"+new URLSearchParams({view:key,...(value("workspaceId") && {workspaceId:value("workspaceId")!})})}>{name}</Anchor>)}</nav></>;
    if (detail && evidence) return <PerformanceReport report={detail} {...{management,realm,href,evidence,navigation}} frameworks={options?.frameworks ?? []} cursor={value("reviewCursor")}/>;
    if (plan && evidence) return <ImprovementPlan {...{plan,management,realm,href,evidence,navigation}} cursor={value("reviewCursor")}/>;
    if (view === "pips" && realm === "jobs" && plans && options && adminViews) {
      const canReadReports = adminViews.includes("performance");
      return <AdminImprovementPlans {...{ plans, options, filters, href, base }} cursor={value("cursor")}
        reportsHref={canReadReports ? niceJobsControlHref(base, "performance", query) : undefined}
        frameworksHref={canReadReports ? niceJobsControlHref(base, "performance-frameworks", query) : undefined}/>;
    }
    const filterForm = (list || plans) && <Form key={JSON.stringify(filters)} method="get" className={panel.filters}><HiddenField name="view" value={view} />{["companyId", "frameworkVersionId"].map(k => value(k) && <HiddenField key={k} name={k} value={value(k)} />)}{management && options && <>{[["divisionId", "Division", options.divisions], ["jobId", "Job", [...new Map(options.jobs.map(j => [j.templateId, { id: j.templateId, name: j.title }])).values()]], ["assignmentId", "Worker", options.workers]].map(([key, label, choices]) => <div key={String(key)} className="nj-field"><ChoiceField name={String(key)} defaultValue={value(String(key)) ?? ""} label={String(label)}
      options={[{ value: "", label: "All authorized" }, ...(choices as { id: string; name: string }[]).map(c => ({ value: c.id, label: c.name }))]} /></div>)}</>}<TextField name="search" defaultValue={value("search")} maxLength={200} label={management ? "Worker / plan search" : plans ? "Find a plan" : "Find reports"} />{(list || plans) && <><TextField type="date" name="from" defaultValue={value("from")} label={plans ? "Plan start from" : "Period start from"} /><TextField type="date" name="until" defaultValue={value("until")} label={plans ? "Plan start before" : "Period start before"} />{list && <ChoiceField name="sort" defaultValue={value("sort") ?? "PERIOD_DESC"} label="Order"
      options={[{ value: "PERIOD_DESC", label: "Newest period first" }, { value: "ID_ASC", label: "Record order" }]} />}{plans && <ChoiceField name="pipStatus" defaultValue={value("pipStatus") ?? ""} label="Plan status"
      options={[{ value: "", label: "All" }, ...["DRAFT", "ACTIVE", "UNDER_REVIEW", "COMPLETED", "CANCELLED"].filter(s => management || s !== "DRAFT").map(s => ({ value: s, label: s.replaceAll("_", " ") }))]} />}{list && management && <ChoiceField name="status" defaultValue={value("status") ?? ""} label="Result status"
      options={[{ value: "", label: "All" }, ...["ON_TRACK", "ATTENTION", "BELOW_EXPECTATION", "NOT_MEASURED"].map(s => ({ label: s }))]} />}</>}<Button type="submit" color="primary" className="button">Filter</Button>
        {filters.search && <Link href={href({ view, search: undefined, cursor: undefined })}>Clear search</Link>}
      </Form>;
    return <RecordPage title={title} context={plans ? "Review plan status, feedback and scheduled reviews." : list ? "Find recorded results by period and open the evidence behind each report." : "Review the metrics and versions used to assess performance."}>{navigation}
      {filterForm && (management && realm === "jobs" && adminViews ? <details className={operations.disclosure}
        open={Boolean(filters.search || filters.jobId || filters.assignmentId || filters.from || filters.until || filters.status || filters.pipStatus || filters.frameworkVersionId || filters.sort === "ID_ASC")}>
        <summary>{plans ? "Find improvement plans" : "Find performance reports"}<ChevronDown size={16} aria-hidden="true"/></summary>
        {filterForm}</details> : filterForm)}
      {options?.truncated && <p>Configuration choices are bounded. Narrow the workforce scope before choosing records.</p>}
      {list && <><h2>{management ? "Recorded performance" : "How am I doing?"}</h2>{!list.records.length && <p>No performance snapshot is recorded for this scope and period. Targets are not assumed.</p>}<div className={panel.group}>{list.records.map(r => <article key={r.id} className={panel.panel}><h3><Link href={href({ view: management ? "performance-detail" : "worker-performance-detail", snapshotId: r.id, reviewCursor: undefined, metricKey: undefined })}>{management ? r.name : r.framework} / {r.periodStart.toISOString().slice(0, 10)}</Link></h3><p>{r.job} / Job v{r.jobVersion} / {r.division}</p><p><Badge value={r.status}/> · Framework v{r.frameworkVersion} / {r.results.length} visible metrics</p><p>Period: {formatUserTime(r.periodStart, list.timezone)} to {formatUserTime(r.periodEnd, list.timezone)} (exclusive)</p><p>{r.results.filter(m => ["ATTENTION", "BELOW_EXPECTATION"].includes(m.status)).length} attention areas in this report</p></article>)}</div>{list.nextCursor && <Link href={href({ cursor: list.nextCursor })}>Next reports</Link>}</>}
      {executive && <section className={panel.panel}><h2>Authorized division and job summary</h2><p>Recorded snapshot counts, not unique workers. Only currently authorized source scopes and the selected period are included.</p>{!executive.records.length && <p>No snapshots are recorded in this period.</p>}<ul>{executive.records.map(r => <li key={r.frameworkVersionId + r.status}>{r.division} / {r.job} / {r.framework} v{r.version} / {r.status.replaceAll("_", " ")}: {r.snapshots} snapshots</li>)}</ul></section>}{executiveUnavailable && <p>Aggregate totals are unavailable for this scope or source coverage. Individual authorized reports remain available.</p>}
      {management && options?.canGenerate && view === "performance" && <Disclosure title="Generate a recorded performance report"><PerformanceSnapshotForm realm={realm} requestId={randomUUID()} workers={options.workers} frameworks={options.frameworks.filter(f => f.status === "PUBLISHED")} /></Disclosure>}
      {view === "performance-frameworks" && options && <><div className={panel.group}>{options.frameworks.map(f => <article key={f.id} className={panel.panel}><h2>{f.definition.name} / v{f.number}</h2><p>{f.status} / {f.definition.period} / {f.definition.timezone}</p><ul>{f.definition.metrics.map(m => <li key={m.key}>{m.name} / {m.source.replaceAll("_", " ")} / {m.target ? "Explicit target configured" : "No target configured"}</li>)}</ul>{f.canManage && f.status === "DRAFT" && <Disclosure title="Edit draft"><PerformanceEditor realm={realm} mode="FRAMEWORK" command={cmd("FRAMEWORK_EDIT", { versionId: f.id, revision: f.revision })} initialFramework={f.definition} divisions={options.divisions} jobs={options.jobs.map(j => ({ id: j.id, name: j.title + " / v" + j.number }))} /></Disclosure>}{f.status === "DRAFT" && f.canPublish && command("FRAMEWORK_PUBLISH", "Publish framework", { versionId: f.id, revision: f.revision }, [reason])}{f.status === "PUBLISHED" && f.canManage && <><Disclosure title="Create next version">{command("FRAMEWORK_VERSION", "Create framework version", { versionId: f.id, revision: f.revision }, [reason])}</Disclosure><Disclosure title="Archive framework">{command("FRAMEWORK_ARCHIVE", "Archive framework", { versionId: f.id, revision: f.revision }, [reason])}</Disclosure></>}</article>)}</div>{!options.frameworks.length && <p>No performance framework is configured.</p>}{options.canCreate && <Disclosure title="Create performance framework"><PerformanceEditor realm={realm} mode="FRAMEWORK" command={cmd("FRAMEWORK_CREATE")} divisions={options.divisions} jobs={options.jobs.map(j => ({ id: j.id, name: j.title + " / v" + j.number }))} /></Disclosure>}</>}
      {plans && <>{plans.records.map(p => <article key={p.id} className={panel.panel}><h2><Link href={href({ view: management ? "pip-detail" : "worker-pip", pipId: p.id, reviewCursor: undefined })}>{p.title}</Link></h2><p><Badge value={p.status}/> · Review <Stamp value={p.reviewAt} timezone="UTC"/> UTC</p>{management && <p>{p.released ? "Released" : "Not released to worker"}</p>}</article>)}{!plans.records.length && <p>No {management ? "authorized" : "released"} improvement plan is available.</p>}{plans.nextCursor && <Link href={href({ cursor: plans.nextCursor })}>Next plans</Link>}</>}
    </RecordPage>;
  } catch (e) {
    if ((isReport || isEvidence || isPlan) && (e instanceof AccessError || e instanceof NiceJobsError || e instanceof ZodError)) {
      const reportBack = isEvidence && value("snapshotId");
      const back = reportBack ? backToReport : href({view:isPlan ? planList : reportList,snapshotId:undefined,pipId:undefined,reviewCursor:undefined,metricKey:undefined,evidenceType:undefined,evidenceId:undefined});
      return <RecordPage title={isPlan ? "Improvement plan unavailable" : isEvidence ? "Performance evidence unavailable" : "Performance report unavailable"}
        back={<Anchor href={back}>{reportBack ? "Back to report" : isPlan ? "Back to improvement plans" : "Back to reports"}</Anchor>}>
        <Feedback tone="danger">{e instanceof NiceJobsError ? e.message : "This record is unavailable in your current workspace."}</Feedback>
      </RecordPage>;
    }
    if (e instanceof AccessError || e instanceof NiceJobsError || e instanceof ZodError) return <RecordPage title={title} back={<Link href={base + (management ? "?view=office-admin" : "?view=my-day")}>{management ? "Back to admin overview" : "My Day"}</Link>}><Feedback>{e instanceof NiceJobsError ? e.message : "This report or plan is unavailable for this account."}</Feedback></RecordPage>; throw e; }
}
