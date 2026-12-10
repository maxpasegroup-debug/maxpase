import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { Link } from "@client/components/ui/navigation";
import { DashboardNotificationButton } from "@client/app/app/nicejobs/dashboard-notification-button";
import { formatUserTime } from "@client/lib/timezone";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";
import { historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { DirectoryEmpty } from "./admin-directory-results";
import s from "@client/app/app/nicejobs/enrollments.module.css";
import layout from "@client/app/app/nicejobs/worker-activity.module.css";
import styles from "@client/app/app/nicejobs/knowledge-records.module.css";

export async function AdminNotifications({ userId, base, realm, query }: { userId: string; base: string; realm: string; query: HistoryQuery }) {
  const input = historyInput(query, ["read"]);
  delete input.search;
  const data = await adminWorkspaceTools.notifications(userId, input);
  const scope = { companyId: typeof input.companyId === "string" ? input.companyId : undefined,
    divisionId: typeof input.divisionId === "string" ? input.divisionId : undefined };
  const empty = input.cursor ? "No older notifications on this page." : input.read === "unread" ? "You have no unread notifications."
    : input.read === "read" ? "You have no read notifications." : "You have no notifications yet.";
  const href = (read = input.read, cursor?: string) => historyHref(base, "admin-notifications", { ...input, read }, cursor);
  return <section className={[s.page, styles.workspace].join(" ")}>
    <header className={s.heading}><h1>Your notifications</h1><p>Review staff updates for the selected business scope.</p></header>
    <AdminTabNav className={"nj-tabs " + layout.toolbar} aria-label="Filter notifications">{[["", "All"], ["unread", "Unread"], ["read", "Read"]].map(([value, label]) =>
      <Link key={label} href={href(value)} aria-current={(input.read || "") === value ? "page" : undefined}>{label}</Link>)}</AdminTabNav>
    {data.records.length ? <div className={s.group}>{data.records.map(item =>
      <article className={s.panel + " " + styles.notice} data-unread={!item.readAt || undefined} key={item.id}>
        <div><div className={styles.meta}><span className={s.badge} data-tone={item.readAt ? undefined : "new"}>{item.readAt ? "Read" : "Unread"}</span>
          <time dateTime={item.createdAt.toISOString()}>{formatUserTime(item.createdAt,"UTC")}</time></div>
          <h2>{item.title}</h2><p className={s.evidence}>{item.message}</p></div>
        <DashboardNotificationButton id={item.id} realm={realm} read={!!item.readAt} adminScope={scope}/>
      </article>)}</div> : <DirectoryEmpty>{empty}</DirectoryEmpty>}
    {(input.cursor || data.nextCursor) && <nav className={s.pager} aria-label="Notification pages">
      {input.cursor && <Link href={href()}>Newest notifications</Link>}
      {data.nextCursor && <Link href={href(input.read, data.nextCursor)}>Older notifications</Link>}
    </nav>}
  </section>;
}
