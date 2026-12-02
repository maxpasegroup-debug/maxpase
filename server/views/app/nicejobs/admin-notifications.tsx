import { Link } from "@client/components/ui/navigation";
import { DashboardNotificationButton } from "@client/app/app/nicejobs/dashboard-notification-button";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";
import { historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";

export async function AdminNotifications({ userId, base, realm, query }: { userId: string; base: string; realm: string; query: HistoryQuery }) {
  const input = historyInput(query, ["read"]);
  delete input.search;
  const data = await adminWorkspaceTools.notifications(userId, input);
  return <section className="nj-workspace nj-admin-directory"><h1>Your notifications</h1>
    <nav className="nj-tabs" aria-label="Filter notifications">{[["", "All"], ["unread", "Unread"], ["read", "Read"]].map(([value, label]) =>
      <Link key={label} href={historyHref(base, "admin-notifications", { ...input, read: value })} aria-current={(input.read || "") === value ? "page" : undefined}>{label}</Link>)}</nav>
    {data.records.length ? data.records.map(item => <article className="nj-financial-record" key={item.id}>
      <h2>{item.title}</h2><p>{item.message}</p><p>{item.readAt ? "Read" : "Unread"} · {item.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</p>
      <DashboardNotificationButton id={item.id} realm={realm} read={!!item.readAt}/>
    </article>) : <p>No notifications in this view.</p>}
    {data.nextCursor && <Link href={historyHref(base, "admin-notifications", input, data.nextCursor)}>Older notifications</Link>}
  </section>;
}
