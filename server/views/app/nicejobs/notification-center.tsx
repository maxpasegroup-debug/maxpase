import type { ReactNode } from "react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { DashboardNotificationButton } from "@client/app/app/nicejobs/dashboard-notification-button";
import { participantHeaderCopy, participantLabels } from "@client/lib/participant-language";
import { formatUserTime } from "@client/lib/timezone";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { DiscoveryPage } from "./discovery-layout";
import styles from "@client/app/app/nicejobs/workspace-discovery.module.css";
import ui from "@client/app/app/nicejobs/overview.module.css";

type ReadFilter = "read" | "unread" | undefined;
export function notificationHref(href: string, read?: string, cursor?: string) {
  const params = new URLSearchParams();
  if (read) params.set("read",read);
  if (cursor) params.set("cursor",cursor);
  return href + (params.size ? "&" + params : "");
}
export function NotificationInbox({ href, read, language, children }: { href: string; read?: ReadFilter; language?: string; children: ReactNode }) {
  const copy = participantHeaderCopy(language);
  return <DiscoveryPage title={copy.notifications} context="Read workspace updates and choose which ones to keep marked as unread.">
    <section className={ui.card}><nav className={styles.tabs} aria-label="Filter notifications">{[["",copy.all],["unread",copy.unread],["read",copy.read]].map(([value,label]) =>
      <Link prefetch={false} key={value} href={notificationHref(href,value)} aria-current={value === (read ?? "") ? "page" : undefined}>{label}</Link>)}</nav>
      <div>{children}</div></section></DiscoveryPage>;
}
export function NotificationRecord({ id, title, message, date, read, language, children }: {
  id: string; title: string; message?: string; date?: string; read: boolean; language?: string; children: ReactNode;
}) {
  const copy = participantHeaderCopy(language);
  return <article id={"notification-"+id} className={styles.notice}><div>
    <div className={styles.meta}><strong data-unread={!read || undefined}>{read ? copy.read : copy.unread}</strong>{date && <small>{date}</small>}</div>
    <h2>{title}</h2>{message && <p>{message}</p>}</div><div className={styles.actions}>{children}</div></article>;
}

export async function NotificationCenter({ userId, href, read, cursor, realm, language, timezone }: {
  userId: string; href: string; read?: ReadFilter; cursor?: string; realm: string; language: string; timezone: string;
}) {
  const page = await participantDashboard.notificationPage(userId,read,cursor);
  const copy = participantHeaderCopy(language);
  return <NotificationInbox {...{href,read,language}}>
    {page.status === "UNAVAILABLE" ? <Feedback tone="warning">{copy.unavailable} <Anchor href={notificationHref(href,read,cursor)}>{participantLabels(language).retry}</Anchor></Feedback>
      : page.status === "UNAUTHORIZED" ? <p>{copy.locked}</p>
      : page.data?.records.length ? page.data.records.map(item => <NotificationRecord key={item.id} id={item.id}
        title={String(item.title ?? copy.notifications)} message={String(item.message ?? "")} read={!!item.readAt} language={language}
        date={item.createdAt instanceof Date ? formatUserTime(item.createdAt,timezone) : undefined}>
        <DashboardNotificationButton id={item.id} read={!!item.readAt} realm={realm} language={language}/></NotificationRecord>)
      : <p>{read === "unread" ? copy.empty : copy.noResults}</p>}
    <div className={styles.actions}>
      {page.data?.nextCursor && <Link prefetch={false} href={notificationHref(href,read,page.data.nextCursor)}>{copy.more}</Link>}
      {cursor && <Link href={notificationHref(href,read)}>First page</Link>}
      {read && page.status === "AVAILABLE" && !page.data?.records.length && <Link href={href}>View all notifications</Link>}
    </div>
  </NotificationInbox>;
}
