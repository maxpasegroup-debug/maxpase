import { ArrowLeft, ArrowRight, BookOpen, ClipboardList, FolderOpen, Target } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { RecordsTable } from "@client/components/ui/records-table";
import { JobsAuthBrand } from "@client/app/sites/jobs-ui/auth-shell";
import { GatewayRecordFilters } from "@client/app/app/nicejobs/gateway-record-filters";
import { gatewayRecordLabels, gatewayRecordViews, type GatewayRecordView } from "@client/lib/gateway-records";
import type { portalService } from "@server/services/portals/service";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import ui from "@client/app/app/nicejobs/enrollments.module.css";
import workforce from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/gateway-records.module.css";

const screens = {
  programs: { noun: "Program", context: "Browse programs available to your account and check their current status.", field: "Program type", icon: BookOpen },
  projects: { noun: "Project", context: "Review the status and target dates of projects in your workspace.", field: "Target date", icon: FolderOpen },
  tasks: { noun: "Task", context: "Check work status and due dates for tasks in your workspace.", field: "Due date", icon: ClipboardList },
  goals: { noun: "Goal", context: "Review goals in your workspace and their target dates.", field: "Target date", icon: Target },
};
const dateFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const openTaskStates = new Set(["BACKLOG", "TODO", "IN_PROGRESS", "BLOCKED"]);

function label(value: string) {
  if (value === "TODO") return "To do";
  if (!value) return "Unspecified";
  return value === value.toUpperCase() ? value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ") : value;
}

type Props = {
  view: GatewayRecordView; base: string; homeHref: string; email: string; training: boolean;
  query: Record<string, string | string[] | undefined>;
  data: Awaited<ReturnType<typeof portalService.dashboard>>;
};

export function GatewayRecords({ view, base, homeHref, email, training, query, data }: Props) {
  const { noun, context, field, icon: Icon } = screens[view];
  const title = gatewayRecordLabels[view];
  const rows = view === "programs"
    ? data.programs.map(row => ({ id: row.id, title: row.name, status: row.status, kind: row.kind, date: null }))
    : data.records.map(row => ({ ...row, kind: null, date: row.dueAt }));
  const search = typeof query.search === "string" ? query.search.trim().slice(0,120) : "";
  const status = typeof query.status === "string" ? query.status.trim().slice(0,120) : "";
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const filters = { ...(search && { search }), ...(status && { status }) };
  const filtered = Boolean(search || status);
  const statuses = [...new Set([...rows.map(row => row.status), status].filter(Boolean))].sort().map(value => ({ value, label: label(value) }));
  const term = search.toLowerCase();
  const matches = rows.filter(row => (!status || row.status === status) && row.title.toLowerCase().includes(term));
  const pageHref = (page?: string, keepFilters = true) => base + "?" + new URLSearchParams({
    view, ...(page && { cursor: page }), ...(keepFilters && filters),
  });
  const now = Date.now();
  const columns = [noun, "Status", field];
  const results = matches.map(row => {
    const overdue = view === "tasks" && row.date && row.date.getTime() < now && openTaskStates.has(row.status);
    return { key: row.id, cells: [
      <strong key="name">{row.title}</strong>,
      <div key="status" className={styles.cardField}><span className={styles.cardLabel} aria-hidden="true">Status</span>
        <span className={ui.badge} data-status={row.status}>{label(row.status)}</span></div>,
      <div key="detail" className={styles.cardField}><span className={styles.cardLabel} aria-hidden="true">{field}</span>
        <div className={styles.date}>{view === "programs" ? label(row.kind ?? "")
        : row.date ? <><time dateTime={row.date.toISOString()}>{dateFormat.format(row.date)}{view === "tasks" && " · " + timeFormat.format(row.date)} UTC</time>
          {overdue && <span className={ui.badge} data-status="OVERDUE">Overdue</span>}</> : <span className={ui.secondary}>No {field.toLowerCase()} set</span>}</div></div>,
    ] };
  });
  return <div className={styles.shell}>
    <Anchor className="nj-dashboard-skip" href="#workspace-records">Skip to records</Anchor>
    <header className={styles.masthead}><div className={styles.bar}>
      <JobsAuthBrand href={homeHref}/>
      <div className={styles.account}><span>{email}</span>
        <Form action={portalLogoutAction}><HiddenField name="site" value="jobs"/><SubmitButton variant="bordered" pendingLabel="Signing out…">Sign out</SubmitButton></Form>
      </div>
    </div></header>
    <main className={[ui.page, workforce.surface, styles.page].join(" ")} id="workspace-records" tabIndex={-1}>
      <Link className={ui.back} href={base + "?view=overview"}><ArrowLeft size={16} aria-hidden="true"/>My workspace</Link>
      <header className={ui.heading}><h1>{title}</h1><p>{context}</p></header>
      <nav className={styles.tabs} aria-label="Workspace records">{gatewayRecordViews.map(key => {
        const TabIcon = screens[key].icon;
        return <Link key={key} href={base + "?view=" + key} aria-current={key === view ? "page" : undefined}>
          <TabIcon size={17} aria-hidden="true"/>{gatewayRecordLabels[key]}</Link>;
      })}</nav>
      <section className={styles.results} aria-label={title + " on this page"}>
        {(rows.length > 0 || filtered) && <GatewayRecordFilters key={pageHref(cursor)} base={base} view={view} cursor={cursor}
          search={search} status={status} statuses={statuses} clearHref={pageHref(cursor,false)}/>}
        {matches.length ? <>
          <p className={styles.count} role="status">{filtered ? matches.length + " of " + rows.length : rows.length} {rows.length === 1 ? noun.toLowerCase() : view} on this page</p>
          <RecordsTable label={title + " on this page"} columns={columns} className={styles.records} rows={results}/>
        </> : <div className={styles.empty} role="status"><Icon size={24} aria-hidden="true"/>
          <h2>{!rows.length && cursor ? "End of the " + view + " list" : filtered ? "No matching " + view + " on this page" : "No " + view + " available"}</h2>
          <p>{!rows.length && cursor ? "Return to the first page to see current records." : filtered ? "Change the search or clear the filters to see other records on this page." : "Any " + view + " available to your account will appear here."}</p>
        </div>}
        {(cursor || data.nextCursor) && <nav className={styles.pager} aria-label={title + " pagination"}>
          {cursor && <Link href={pageHref()}><ArrowLeft size={16} aria-hidden="true"/>First page</Link>}
          {data.nextCursor && <Link href={pageHref(data.nextCursor)}>Next page<ArrowRight size={16} aria-hidden="true"/></Link>}
        </nav>}
      </section>
      <nav className={styles.related} aria-label="Related participant workspaces">
        <Link href={base + "?view=opportunities"}>Opportunities</Link><Link href={base + "?view=my-applications"}>My applications</Link>
        {training && <Link href={base + "?view=my-onboarding"}>My onboarding</Link>}
      </nav>
    </main>
  </div>;
}
