import { Anchor } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { LinkButton } from "@client/components/ui/link-button";
import { Card, CardBody, CardHeader } from "@client/components/ui/primitives";
import { Bell, ChevronRight, Mail, MailOpen } from "lucide-react";
import { DashboardNotificationButton } from "@client/app/app/nicejobs/dashboard-notification-button";
import { participantHeaderCopy, participantLabels } from "@client/lib/participant-language";
import { formatUserTime } from "@client/lib/timezone";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import styles from "@client/app/app/nicejobs/dashboard-header-tools.module.css";

export async function NotificationCenter({ userId, href, read, cursor, realm, language, timezone }: {
  userId: string; href: string; read?: "read" | "unread"; cursor?: string; realm: string; language: string; timezone: string;
}) {
  const page = await participantDashboard.notificationPage(userId, read, cursor);
  const copy = participantHeaderCopy(language);
  const filters = [{ value: "", label: copy.all }, { value: "unread", label: copy.unread }, { value: "read", label: copy.read }];
  const filtered = (value?: string) => value ? href + "&read=" + value : href;
  return <section className={styles.center}>
    <header className={styles.centerHeading}><span className={styles.emptyIcon}><Bell size={23}/></span><h1>{copy.notifications}</h1></header>
    <Card shadow="none" className={styles.inbox}>
      <CardHeader className={styles.inboxHead}><nav aria-label={copy.notifications}>{filters.map(({ value, label }) =>
        <LinkButton key={value} prefetch={false} href={filtered(value)} variant="light" radius="full"
          aria-current={value === (read ?? "") ? "page" : undefined}>{label}</LinkButton>)}</nav></CardHeader>
      <CardBody className={styles.inboxBody}>
        {page.data?.records.length ? page.data.records.map(item => {
          const isRead = !!item.readAt;
          return <article key={item.id} id={"notification-" + item.id} className={styles.record}>
            <span className={styles.menuIcon}>{isRead ? <MailOpen size={18} /> : <Mail size={18} />}</span>
            <div><h2>{String(item.title ?? copy.notifications)}</h2><p>{String(item.message ?? "")}</p>
              <small>{isRead ? copy.read : copy.unread}{item.createdAt instanceof Date && " · " + formatUserTime(item.createdAt, timezone)}</small>
            </div><DashboardNotificationButton id={item.id} realm={realm} read={isRead} language={language} />
          </article>;
        }) : <div className={styles.empty}>
          
          <Feedback tone={page.status === "UNAVAILABLE" ? "warning" : "primary"}>{page.status === "UNAUTHORIZED" ? copy.locked : page.status === "UNAVAILABLE" ? copy.unavailable : read === "unread" ? copy.empty : copy.noResults}
          {page.status === "UNAVAILABLE" && <Anchor href={filtered(read)}> {participantLabels(language).retry}</Anchor>}
          </Feedback>
        </div>}
        {page.data?.nextCursor && <LinkButton prefetch={false} className={styles.footer} href={filtered(read) + "&cursor=" + encodeURIComponent(page.data.nextCursor)} endContent={<ChevronRight size={16} />}>{copy.more}</LinkButton>}
      </CardBody>
    </Card>
  </section>;
}
