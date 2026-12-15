import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { ShieldCheck } from "lucide-react";
import { AccountLifecycleForm } from "@client/app/app/nicejobs/account-lifecycle-form";
import { accountStatusLabels, availableAccountActions, type AccountStatus } from "@client/lib/nicejobs-account-status";
import type { accountHistory } from "@server/services/nicejobs/account-lifecycle";

export function AccountLifecyclePanel({ directory, targetId, account, canManage, history, historyHref }: {
  directory: "participant" | "staff"; targetId: string; account: { status: AccountStatus; updatedAt: Date };
  canManage: boolean; history: Awaited<ReturnType<typeof accountHistory>>; historyHref: (after: string) => string;
}) {
  return <section aria-label="Account access"><h2>{directory === "participant" && <ShieldCheck aria-hidden="true"/>}Account access</h2>
    {directory === "staff" && <p>Status · <strong>{accountStatusLabels[account.status]}</strong></p>}
    {canManage && availableAccountActions(account.status).map(operation => <AccountLifecycleForm key={operation}
      directory={directory} targetId={targetId} expected={account.updatedAt.toISOString()} operation={operation}/>)}
    <h3>Account history</h3>
    {history.events.length ? <ol>{history.events.map(event => <li key={event.id}><strong>{event.action}</strong>
      {" · "}<time dateTime={event.at.toISOString()}>{event.at.toISOString().replace("T", " ").slice(0, 19)} UTC</time>
      {event.actor && <> · {event.actor}</>}{event.reason && <p>{event.reason}</p>}</li>)}</ol> : <p>No account status changes recorded.</p>}
    {history.next && <AdminNavLink href={historyHref(history.next)}>Older account changes</AdminNavLink>}
  </section>;
}
