import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { Link } from "@client/components/ui/navigation";
import { DashboardNotificationButton } from "@client/app/app/nicejobs/dashboard-notification-button";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";
import { historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { DirectoryEmpty } from "./admin-directory-results";

export async function AdminNotifications({ userId, base, realm, query }: { userId: string; base: string; realm: string; query: HistoryQuery }) {
  const input = historyInput(query, ["read"]);
  delete input.search;
  const data = await adminWorkspaceTools.notifications(userId, input);
  const scope = { companyId: typeof input.companyId === "string" ? input.companyId : undefined,
    divisionId: typeof input.divisionId === "string" ? input.divisionId : undefined };
  const empty = input.cursor ? "No older notifications on this page." : input.read === "unread" ? "You have no unread notifications."
    : input.read === "read" ? "You have no read notifications." : "You have no notifications yet.";
  return <section className="nj-workspace nj-admin-directory"><h1>Your notifications</h1>
    <AdminTabNav className="nj-tabs" aria-label="Filter notifications">{[["", "All"], ["unread", "Unread"], ["read", "Read"]].map(([value, label]) =>
      <Link key={label} href={historyHref(base, "admin-notifications", { ...input, read: value })} aria-current={(input.read || "") === value ? "page" : undefined}>{label}</Link>)}</AdminTabNav>
    {data.records.length ? data.records.map(item => <article className="nj-financial-record" key={item.id}>
      <h2>{item.title}</h2><p>{item.message}</p><p>{realm === "jobs"
        ? <span className="nj-admin-result" data-result={item.readAt ? "READ" : "UNREAD"}>{item.readAt ? "Read" : "Unread"}</span>
        : item.readAt ? "Read" : "Unread"} · <time dateTime={item.createdAt.toISOString()}>{item.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time></p>
      <DashboardNotificationButton id={item.id} realm={realm} read={!!item.readAt} adminScope={scope}/>
    </article>) : realm === "jobs" ? <DirectoryEmpty>{empty}</DirectoryEmpty> : <p>{empty}</p>}
    {input.cursor && <Link href={historyHref(base, "admin-notifications", input)}>Newest notifications</Link>}
    {data.nextCursor && <Link href={historyHref(base, "admin-notifications", input, data.nextCursor)}>Older notifications</Link>}
  </section>;
}
