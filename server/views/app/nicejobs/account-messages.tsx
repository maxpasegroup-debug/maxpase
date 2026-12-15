import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { LeadCommand } from "@client/app/app/nicejobs/lead-form";
import { formatUserTime } from "@client/lib/timezone";
import { AccessError } from "@server/services/authorization/engine";
import { accountMessages } from "@server/services/nicejobs/account-messages";
import styles from "@client/app/app/nicejobs/enrollments.module.css";

export async function AccountMessages({userId,base,realm,timezone,id,cursor}:{
  userId:string; base:string; realm:string; timezone:string; id?:string; cursor?:string;
}) {
  const inbox = base + "?view=notifications&section=account-messages";
  const back = <Link className={styles.back} href={id ? inbox : base+"?view=notifications"}><ArrowLeft size={16}/>{id ? "Account messages" : "Notifications"}</Link>;
  try {
    const page = await accountMessages(userId,id,cursor);
    const message = id ? page.rows[0] : null;
    return <section className={styles.page}>{back}
      <header className={styles.heading}><h1>{message?.title ?? "Account messages"}</h1>
        {message?.publishedAt && <p>{formatUserTime(message.publishedAt,timezone)}</p>}</header>
      {message ? <article className={styles.panel}>
        {message.summary && <p>{message.summary}</p>}{message.purpose && <p>{message.purpose}</p>}
        <p className={styles.evidence}>{message.communicationTemplate?.body ?? message.body}</p>
        {message.requiredAck && (message.recipientAcknowledgedAt ? <p>Acknowledged {formatUserTime(message.recipientAcknowledgedAt,timezone)}</p>
          : <LeadCommand realm={realm} actionType="KNOWLEDGE" label="Acknowledge message"
            command={{operation:"ACK",versionId:message.id,idempotencyKey:randomUUID()}}/>)}
      </article> : page.rows.length ? <>
        <ul className={styles.accountMessages}>{page.rows.map(row => <li key={row.id}>
          <Link href={inbox+"&versionId="+encodeURIComponent(row.id)}>{row.title}</Link>
          {row.publishedAt && <small>{formatUserTime(row.publishedAt,timezone)}</small>}
        </li>)}</ul>
        {page.next && <Link href={inbox+"&cursor="+encodeURIComponent(page.next)}>Older messages</Link>}
      </> : <div className={styles.empty}><h2>{id ? "Message unavailable" : cursor ? "No older messages" : "No account messages yet"}</h2>
        {cursor && <Link href={inbox}>First page</Link>}</div>}
    </section>;
  } catch (error) {
    if (!(error instanceof AccessError)) throw error;
    return <section className={styles.page}>{back}<h1>Account messages unavailable</h1></section>;
  }
}
