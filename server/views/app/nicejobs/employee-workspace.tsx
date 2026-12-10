import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { BadgeCheck, BookOpen, ChartNoAxesCombined, ClipboardCheck, Coins, ContactRound, ListChecks, UsersRound, Wallet } from "lucide-react";
import { AdminSectionNavigation } from "./admin-section-navigation";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { ParticipantNav } from "@client/app/app/nicejobs/participant-nav";
import activityStyles from "@client/app/app/nicejobs/enrollments.module.css";
import { WorkerActivity, WorkDayRecord } from "./worker-activity";
import { LearningOverview } from "./learning-overview";
import { GoalsPanel } from "./goals-panel";
import { EarningsSummary } from "./earnings-summary";
import { randomUUID } from "node:crypto";
import { AccessError } from "@server/services/authorization/engine";
import { employeeService as service } from "@server/services/nicejobs/employee";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { formatUserTime } from "@client/lib/timezone";
import { EmployeeCommand, type EmployeeField } from "@client/app/app/nicejobs/employee-form";

const reason: EmployeeField = { name: "reason", label: "Reason", type: "textarea", required: true };
const workforceSections = [
  { key: "active-workforce", label: "Workforce", Icon: UsersRound },
  { key: "performance", label: "Performance", Icon: ChartNoAxesCombined },
  { key: "finance-wallets", label: "Wallets", Icon: Wallet },
  { key: "content-management", label: "Content", Icon: BookOpen, kind: "SOP" },
  { key: "lead-pool", label: "Lead pool", Icon: ContactRound },
  { key: "workforce-command", label: "Needs attention", Icon: ClipboardCheck },
  { key: "finance-incentives", label: "Incentives", Icon: Coins },
  { key: "activation", label: "Activation", Icon: BadgeCheck },
  { key: "onboarding", label: "Onboarding", Icon: ListChecks },
];
export async function EmployeeWorkspace({ userId, realm, base, query, adminViews }: { adminViews?: string[]; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = value("view") ?? "my-day";
  const href = (changes: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const k of ["view", "companyId", "divisionId", "jobId", "managerId", "status", "attention", "search", "assignmentId", "applicationReference", "workView", "cursor", "managerSearch", "managerCursor", "blockerCursor", "workspaceId"]) if (value(k)) p.set(k, value(k)!); for (const [k, v] of Object.entries(changes)) { if (v) p.set(k, v); else p.delete(k); } return `${base}?${p}`; };
  let workspaceId: string | undefined;
  const command = (operation: string, data: Record<string, unknown> = {}) => ({ operation, idempotencyKey: randomUUID(), ...(workspaceId && ["DAILY_REPORT","BLOCKER","REMIND"].includes(operation) ? {workspaceId} : {}), ...data });
  try {
    if (["active-workforce", "worker-detail", "activation"].includes(view)) {
      const nav = await service.navigation(userId);
      if (view === "activation" && !nav.activate || view !== "activation" && !nav.manage) throw new AccessError("Management access unavailable");
      const detail = view === "worker-detail" && value("assignmentId") ? await service.detail(userId, value("assignmentId")!, value("blockerCursor")) : null;
      const ready = view === "activation" ? await onboardingService.list(userId, false, { status: "READY", ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), ...(value("companyId") ? { companyId: value("companyId") } : {}), ...(value("cursor") ? { after: value("cursor") } : {}) }) : null;
      const candidate = view === "activation" && value("applicationReference") ? await onboardingService.detail(userId, value("applicationReference")!, false) : null;
      const people = detail?.canManage || candidate ? await service.managers(userId, detail?.assignment.divisionId ?? candidate!.divisionId, value("managerSearch"), value("managerCursor")) : null;
      const filters = Object.fromEntries(["companyId", "divisionId", "jobId", "managerId", "status", "attention", "search"].flatMap(k => value(k) ? [[k, value(k)!]] : []));
      const list = view === "active-workforce" ? await service.workforce(userId, { ...filters, ...(value("cursor") ? { after: value("cursor") } : {}) }) : null;
      const listOptions = list ? await service.options(userId) : null;
      return <section className="nj-workspace nj-employee-management"><header><p>AIRA Career Hub / Nice Jobs</p><h1>{view === "activation" ? "Ready for Activation" : detail ? detail.assignment.name : "People and goals"}</h1></header>
        {detail && <GoalsPanel userId={userId} realm={realm} base={base} assignmentId={detail.assignment.id} />}
        {adminViews ? <AdminSectionNavigation base={base} query={query} adminViews={adminViews} sections={workforceSections} label="Workforce management"/> : <nav aria-label="Workforce management"><Link href={base + "?view=performance"}>Performance</Link><Link href={base+"?view=worker-wallet"}>Wallet</Link><Link href={base + "?view=content-management&kind=SOP"}>Content</Link>{nav.leads && <Link href={href({ view: "lead-pool", cursor: undefined, status: undefined, search: undefined, attention: undefined, jobId: undefined, managerId: undefined, assignmentId: undefined })}>Lead Pool</Link>}<Link href={href({ view: "active-workforce", assignmentId: undefined, applicationReference: undefined, cursor: undefined })}>Workforce</Link>{nav.command && <Link href={base + "?view=workforce-command"}>Command Center</Link>}<Link href={base+"?view=finance-wallets"}>Financial control</Link>{nav.activate && <Link href={href({ view: "activation", assignmentId: undefined, cursor: undefined })}>Ready for Activation</Link>}<Link href={href({ view: "onboarding", assignmentId: undefined, applicationReference: undefined, cursor: undefined, status: undefined })}>Onboarding</Link></nav>}
        {list && <><AdminDirectoryFilters title="Find participants" active={["jobId", "managerId", "status", "attention", "search"].some(key => value(key))}><Form method="get" className="nj-filters"><HiddenField name="view" value="active-workforce" />{listOptions && [["companyId", "Company", [listOptions.company]], ["divisionId", "Division", listOptions.divisions], ["jobId", "Job", listOptions.jobs], ["managerId", "Manager", listOptions.managers]].map(([key, label, choices]) => <div key={String(key)} className="nj-field"><ChoiceField name={String(key)} defaultValue={value(String(key)) ?? ""} label={String(label)}
      options={[{ value: "", label: "All authorized" }, ...(choices as { id: string; name: string }[]).map(c => ({ value: c.id, label: c.name }))]} /></div>)}<TextField name="search" defaultValue={value("search")} maxLength={120} label="Search" /><ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
      options={[{ value: "", label: "All" }, ...["ACTIVE", "SUSPENDED", "PREPARED", "ENDED"].map(s => ({ label: s }))]} /><ChoiceField name="attention" defaultValue={value("attention") ?? ""} label="Attention"
      options={[{ value: "", label: "All" }, ...(list.canFilterBlockers ? [{ value: "BLOCKED", label: "Open blockers" }] : []), ...(list.canFilterOverdue ? [{ value: "OVERDUE", label: "Overdue work" }] : []), { value: "NO_MANAGER", label: "Manager not assigned" }]} /><Button type="submit" color="primary" className="button">Filter</Button>{["jobId", "managerId", "status", "attention", "search"].some(key => value(key)) && <Link href={href({jobId: undefined, managerId: undefined, status: undefined, attention: undefined, search: undefined, cursor: undefined})}>Clear filters</Link>}</Form></AdminDirectoryFilters><p>{list.company}</p>{listOptions?.truncated && <p>Filter choices are limited to the first 100 authorized jobs and managers.</p>}<div className="nj-worker-list">{list.records.map(w => <article key={w.id}><h2><Link href={href({ view: "worker-detail", assignmentId: w.id, cursor: undefined })}>{w.name}</Link></h2><p>{w.title} / v{w.version} / {w.division}</p>{w.leadCounts && <p>Contacts today: {w.leadCounts.contactsToday} / Leads: {w.leadCounts.assigned} / Pending follow-ups: {w.leadCounts.pending} / Overdue: {w.leadCounts.overdue}</p>}<p>{w.status} / Manager: {w.manager ?? "Not assigned"}</p><p>{w.startDate ? formatUserTime(w.startDate, "UTC") : "Start date not recorded"}</p><p>In progress: {w.workingTasks ?? "Unavailable"} / Overdue: {w.overdueTasks ?? "Unavailable"} / Blockers: {w.openBlockers ?? "Unavailable"}</p>{!w.readinessBacked && w.status === "ACTIVE" && <p>Direct assignment</p>}</article>)}</div>{!list.records.length && <p>No workers match this scope and filter.</p>}{list.nextCursor && <Link href={href({ cursor: list.nextCursor })}>Next page</Link>}</>}
        {ready && <><p>Activation requires an independent authorized human and valid business-area membership.</p><ul>{ready.records.map(r => <li key={r.reference}><Link href={href({ applicationReference: r.reference, cursor: undefined })}>{r.candidate} / {r.title} / {r.division}</Link></li>)}</ul>{!ready.records.length && <p>No readiness-backed candidates in this scope.</p>}{ready.nextCursor && <Link href={href({ cursor: ready.nextCursor })}>Next page</Link>}</>}
        {people && <Form method="get" className="nj-filters"><HiddenField name="view" value={view} />{["companyId", "divisionId", "assignmentId", "applicationReference"].map(k => value(k) && <HiddenField key={k} name={k} value={value(k)} />)}<TextField name="managerSearch" defaultValue={value("managerSearch")} label="Find manager" /><Button type="submit">Search people</Button>{people.nextCursor && <Link href={href({ managerCursor: people.nextCursor })}>More people</Link>}</Form>}
        {candidate && candidate.status === "READY" && <section><h2>Activate {candidate.candidate}</h2><p>{candidate.title} / {candidate.division} / Job version {candidate.version}</p><EmployeeCommand realm={realm} command={command("ACTIVATE", { applicationReference: candidate.reference, revision: candidate.revision })} label="Activate worker" fields={[{ name: "managerId", label: "Manager (optional)", type: "select", choices: people?.records }, { name: "startDate", label: "Start date and time (UTC)", type: "datetime-local", required: true, value: new Date().toISOString().slice(0, 16) }, reason]} /></section>}
        {detail && <><Link href={href({ view: "active-workforce", assignmentId: undefined })}>Back to Workforce</Link><p>{detail.assignment.company} / {detail.assignment.division} / {detail.assignment.title} / v{detail.assignment.version}</p><p>{detail.assignment.status} / Manager: {detail.assignment.manager ?? "Not assigned"}</p>{detail.leadCounts && <section><h2>Lead Work</h2><p>{detail.leadCounts.contactsToday} contacts recorded today / {detail.leadCounts.assigned} assigned leads / {detail.leadCounts.pending} pending follow-ups / {detail.leadCounts.overdue} overdue</p><Link href={href({ view: "lead-pool", workerAssignmentId: detail.assignment.id, divisionId: detail.assignment.divisionId, status: undefined, search: undefined, attention: undefined, jobId: undefined, managerId: undefined, cursor: undefined })}>Open worker leads</Link></section>}{detail.canManage && <Disclosure title="Set manager"><EmployeeCommand realm={realm} label="Set manager" command={command("SET_MANAGER", { assignmentId: detail.assignment.id, revision: detail.assignment.revision })} fields={[{ name: "managerId", label: "Manager", type: "select", required: true, choices: people?.records }, reason]} /></Disclosure>}
          {detail.canAssign && <Disclosure id="assign-small-job" title="Assign a small job"><p>Assign work to {detail.assignment.name} for {detail.assignment.title}. Select practical training to count it toward this level.</p><EmployeeCommand realm={realm} label="Assign small job" command={command("ASSIGN_TASK", { assignmentId: detail.assignment.id })} fields={[{ name: "title", label: "Small job title", required: true }, { name: "isLevelTraining", label: "Count toward this level’s practical training", type: "checkbox", value: "on" }, { name: "description", label: "Instructions", type: "textarea" }, { name: "priority", label: "Priority", type: "select", value: "NORMAL", choices: ["LOW", "NORMAL", "HIGH", "CRITICAL"].map(id => ({ id, name: id })) }, { name: "dueDate", label: "Deadline (UTC, optional)", type: "datetime-local" }, { name: "evidenceRequired", label: "Require completion evidence", type: "checkbox" }, reason]} /></Disclosure>}
          <section><h2>Current Tasks</h2><ul>{detail.tasks.map(t => <li key={t.id}>{t.title} / {t.status} / {t.dueDate ? formatUserTime(t.dueDate, detail.timezone) : "No deadline"}</li>)}</ul>{!detail.tasks.length && <p>No readable tasks in this work window.</p>}</section><section><h2 id="my-blockers">Blockers</h2>{detail.blockers === null ? <p>Blocker access is not authorized.</p> : detail.blockers.length ? detail.blockers.map(b => <article key={b.id}><h3>{b.reason ?? "Blocker"}</h3><p>{b.description}</p><p>{b.taskId ? detail.tasks.find(t => t.id === b.taskId)?.title ?? "Related task unavailable in this window." : "Worker-level blocker"}</p><p>{b.status} / {formatUserTime(b.createdAt, detail.timezone)} / Open for {Math.max(0, Math.floor((detail.asOf.getTime() - b.createdAt.getTime()) / 3600000))} hours</p>{b.status === "OPEN" && <EmployeeCommand realm={realm} label="Resolve blocker" command={command("RESOLVE_BLOCKER", { blockerId: b.id, revision: b.revision })} fields={[reason]} />}</article>) : <p>No open blockers in this page.</p>}{detail.blockerNextCursor && <Link href={href({ blockerCursor: detail.blockerNextCursor })}>More open blockers</Link>}</section>
          <section><h2>Recent Daily Reports</h2>{detail.reports === null ? <p>Report access is not authorized.</p> : detail.reports.length ? detail.reports.map(r => <article key={r.id}><h3>{r.reportDate} / Revision {r.revision}</h3><p>{r.notes ?? "No notes"}</p>{r.operationalSnapshot && <p>{(() => { const s = JSON.parse(r.operationalSnapshot!); return s.status === "AVAILABLE" ? s.leadsWorked + " leads worked / " + s.contactsRecorded + " contacts recorded / " + s.followupsCompleted + " follow-ups completed / " + s.followupsPending + " pending at submission" : "Lead source unavailable at submission."; })()}</p>}<p>{formatUserTime(r.submittedAt, detail.timezone)}</p></article>) : <p>No reports submitted.</p>}</section>
          {detail.canRemind && <Disclosure title="Send reminder"><EmployeeCommand realm={realm} label="Send reminder" command={command("REMIND", { assignmentId: detail.assignment.id })} fields={[{ name: "kind", label: "Reminder", type: "select", required: true, choices: ["DUE", "OVERDUE", "MISSING_REPORT", "BLOCKER", "PENDING"].map(id => ({ id, name: id.replaceAll("_", " ") })) }, reason]} /></Disclosure>}</>}
      </section>;
    }
    const day = await service.day(userId,undefined,value("workspaceId"));
    workspaceId=day.assignment.id;
    const work = view === "my-work" ? await service.work(userId, { workspaceId, view: value("workView") ?? "all", search: value("search") ?? "", ...(value("cursor") ? { after: value("cursor") } : {}) }) : null;
    if (["my-day", "my-work", "worker-reports"].includes(view)) {
      return <WorkerActivity {...{ view, day, work, realm, command, base }} workView={value("workView")} cursor={value("cursor")} search={value("search")}>
        {view === "my-day" && <LearningOverview userId={userId} base={base}/>}
        {view !== "worker-reports" && <GoalsPanel userId={userId} realm={realm} base={base}/>}
        {view === "my-day" && <EarningsSummary userId={userId} base={base}/>}
      </WorkerActivity>;
    }
    return <section className="nj-workspace nj-worker"><header><p>{day.assignment.company} / {day.assignment.division}</p>
      <h1>{view === "worker-help" ? "Help" : "Today"}</h1><p>{day.assignment.name} / {day.assignment.title}</p></header><ParticipantNav base={base} view={view}/>
      {view === "worker-help" && <><section><h2>Your support</h2><p>Manager: {day.assignment.manager ?? "Not assigned"}</p><Link href={base + "?view=worker-performance"}>Performance and improvement</Link> / <Link href={base + "?view=worker-messages"}>Messages</Link> / <Link href={base + "?view=worker-sops"}>Work instructions</Link></section><WorkDayRecord {...{ day, realm, command }}/></>}
      {view === "worker-resources" && <section><h2>Assigned instructions</h2><div className="nj-worker-task-list">{day.tasks.map(t => <article id={"task-" + t.id} key={t.id}><h3>{t.title}</h3>
        <p>{t.status.replaceAll("_", " ")} / {t.priority} / {t.dueDate ? formatUserTime(t.dueDate, day.timezone) : "No deadline"}</p><p className="nj-instructions">{t.description ?? "Instructions not configured."}</p>
        <Link href={base + "?view=work-sops&type=TASK&resourceId=" + t.id}>Related SOP</Link>{t.evidenceRequired && <p>Completion evidence required.</p>}</article>)}</div>
        {!day.tasks.length && <p>{day.canReadTasks ? "No tasks match this view." : "Task access is not authorized."}</p>}</section>}
      {view === "worker-training" && <section><h2>Your Training</h2><Link href={`${base}?view=my-onboarding`}>Open My Onboarding</Link></section>}
      {view === "worker-profile" && <section><h2>{day.assignment.name}</h2><p>{day.assignment.title} / Job version {day.assignment.version}</p><p>{day.assignment.company} / {day.assignment.division}</p><p>Manager: {day.assignment.manager ?? "Not assigned"}</p><p>{day.assignment.startDate ? formatUserTime(day.assignment.startDate, day.timezone) : "Start date not recorded"}</p></section>}
    </section>;
  } catch (e) {
    if (e instanceof AccessError && ["active-workforce", "worker-detail", "activation"].includes(view)) return <section className="nj-workspace"><h1>Workforce access required</h1><p>Your account needs permission for the selected workforce records or filters.</p><Link href={base}>Return to your gateway</Link></section>;
    if (e instanceof AccessError && ["my-day", "my-work", "worker-reports"].includes(view)) {
      return <section className={activityStyles.page}><div className={activityStyles.empty}><h1>Worker access required</h1>
        <p>This workspace requires an active assignment and the appropriate permissions.</p>
        <Link href={base + "?view=my-onboarding"}>Open my training</Link></div><ParticipantNav base={base} view={view}/></section>;
    }
    if (e instanceof AccessError) return <section className="nj-workspace"><h1>{view === "worker-wallet" ? "Wallet" : "Your workspace"}</h1><ParticipantNav base={base} view={view} /><p>This workspace requires an active assignment and the appropriate permissions.</p><Link href={`${base}?view=my-onboarding`}>My Onboarding</Link></section>; throw e; }
}
