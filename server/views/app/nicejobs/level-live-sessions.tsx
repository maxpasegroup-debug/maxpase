import { ArrowUpRight, CalendarClock, MapPin, Users, Video } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import type { trainingSessions } from "@server/services/nicejobs/training-sessions";
import styles from "@client/app/app/nicejobs/training-sessions.module.css";

type UpcomingSession = Awaited<ReturnType<typeof trainingSessions.upcoming>>[number];

export function UpcomingSessions({ sessions, title, first, next }: {
  sessions: UpcomingSession[]; title?: string; first?: string; next?: string;
}) {
  const timeZone = "Asia/Kolkata";
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, day: "2-digit" });
  const month = new Intl.DateTimeFormat("en-GB", { timeZone, month: "short" });
  const range = new Intl.DateTimeFormat("en-IN", {
    timeZone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZoneName: "short",
  });
  return <section className={styles.panel} aria-labelledby="level-live-sessions">
    <header className={styles.header}><div><h1 id="level-live-sessions">Live Sessions</h1>{title && <p>{title}</p>}</div></header>
    {sessions.length ? <div className={styles.upcoming}>{sessions.map(row =>
      <article className={styles.upcomingItem} key={row.id}>
        <span className={styles.dateBox} aria-hidden="true"><strong>{day.format(row.startsAt)}</strong>
          <span>{month.format(row.startsAt)}</span></span>
        <div><h2>{row.title}</h2><p>{range.formatRange(row.startsAt, row.endsAt)} · {row.division.name}</p>
          {row.facilitator && <p><Users size={13} aria-hidden/> {row.facilitator}</p>}
          {row.location && <p><MapPin size={13} aria-hidden/> {row.location}</p>}
          {row.description && <p>{row.description}</p>}</div>
        {row.joinUrl && <Anchor href={row.joinUrl} target="_blank" rel="noopener noreferrer" aria-label={"Join online · " + row.title}>
          <Video size={15} aria-hidden/>Join online<ArrowUpRight size={14} aria-hidden/></Anchor>}
      </article>)}</div> :
      <div className={styles.empty}><CalendarClock size={28} aria-hidden/>
        <h2>{first ? "No more sessions" : "No upcoming sessions"}</h2>
        {!first && <p>When your trainer schedules a session for this job, you’ll see it here.</p>}
      </div>}
    {(first || next) && <nav className={styles.actions} aria-label="Session pages">
      {first && <Link href={first}>First sessions</Link>}
      {next && <Link href={next}>Later sessions</Link>}
    </nav>}
  </section>;
}
