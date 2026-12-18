import { CalendarDays, CalendarPlus, Clock3, MapPin, Users, Video } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { TrainingSessionCancel, TrainingSessionForm } from "@client/app/app/nicejobs/training-session-form";
import { trainingSessions, type SessionPosting } from "@server/services/nicejobs/training-sessions";
import { formatUserTime } from "@client/lib/timezone";
import styles from "@client/app/app/nicejobs/training-sessions.module.css";

type Query = Record<string, string | string[] | undefined>;
type Props = { userId: string; query: Query; posting: SessionPosting & { href: string; title: string } };
type Row = Awaited<ReturnType<typeof trainingSessions.management>>["rows"][number];

function wallClock(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { date: `${value.year}-${value.month}-${value.day}`, time: `${value.hour}:${value.minute}` };
}

function dateBadge(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, day: "2-digit", month: "short" }).formatToParts(instant);
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { day: value.day, month: value.month };
}

function statusOf(row: Row, now: Date) {
  if (row.status === "CANCELLED") return "CANCELLED";
  if (row.status === "COMPLETED" || row.endsAt < now) return "COMPLETED";
  return "SCHEDULED";
}

function SessionItem({ row, now, editHref, canManage, posting }: { posting: Props["posting"]; row: Row; now: Date; editHref: string; canManage: boolean }) {
  const status = statusOf(row, now);
  const date = dateBadge(row.startsAt, row.timezone);
  return <li className={styles.item}>
    <span className={styles.dateBox} aria-hidden="true"><strong>{date.day}</strong><span>{date.month}</span><small>{row.timezone}</small></span>
    <div className={styles.body}>
      <h3>{row.title}</h3>
      <div className={styles.meta}>
        <span><Clock3 size={13} aria-hidden="true"/> {formatUserTime(row.startsAt, row.timezone)} – {formatUserTime(row.endsAt, row.timezone)}</span>
        <span><CalendarDays size={13} aria-hidden="true"/> {row.division.name}</span>
        {row.facilitator && <span><Users size={13} aria-hidden="true"/> {row.facilitator}</span>}
        {row.location && <span><MapPin size={13} aria-hidden="true"/> {row.location}</span>}
        {row.joinUrl && <span><Video size={13} aria-hidden="true"/> Online</span>}
      </div>
      {row.description && <p>{row.description}</p>}
    </div>
    <div className={styles.actions}>
      <span className={styles.chip} data-status={status}>{status === "SCHEDULED" ? "Scheduled" : status === "CANCELLED" ? "Cancelled" : "Completed"}</span>
      {canManage && status === "SCHEDULED" && <><Link href={editHref}>Edit</Link><TrainingSessionCancel id={row.id} posting={posting} revision={row.revision}/></>}
    </div>
  </li>;
}

export async function TrainingSessionsPanel({ userId, query, posting }: Props) {
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const [page, requested] = await Promise.all([
    trainingSessions.management(userId, divisionId, typeof query.after === "string" ? query.after : undefined, posting),
    typeof query.session === "string" && query.session !== "new" ? trainingSessions.detail(userId, query.session, posting) : null,
  ]);
  const now = new Date();
  const listHref = (after?: string) => posting.href + (after ? "&after=" + encodeURIComponent(after) : "");
  const returnHref = listHref();
  const editHref = (id: string) => returnHref + "&session=" + encodeURIComponent(id);
  const creating = query.session === "new";
  const editing = requested ? (() => {
    const start = wallClock(requested.startsAt, requested.timezone), end = wallClock(requested.endsAt, requested.timezone);
    return {
      id: requested.id, revision: requested.revision, divisionId: requested.divisionId,
      title: requested.title, description: requested.description, facilitator: requested.facilitator,
      startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time,
      timezone: requested.timezone, location: requested.location, joinUrl: requested.joinUrl, capacity: requested.capacity,
    };
  })() : undefined;
  const upcoming = page.rows.filter(row => statusOf(row, now) === "SCHEDULED").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const past = page.rows.filter(row => statusOf(row, now) !== "SCHEDULED");
  const canEdit = (id: string) => page.canManage && page.areas.some(area => area.id === id);
  const showForm = page.canManage && (creating || !!editing && canEdit(editing.divisionId));
  return <section className={styles.management} aria-label="Live sessions">
    <header className={styles.header}><div><h2>Live sessions · {posting.title}</h2>
      <p>Only participants who unlock this job level can see these sessions.</p></div>
      {page.canManage && !showForm && <Link className={styles.primary} href={returnHref + "&session=new"}><CalendarPlus size={17} aria-hidden="true"/>Schedule session</Link>}
    </header>
    {!page.canManage && !page.rows.length && <Feedback>No training sessions are available in your authorized business areas.</Feedback>}
    {query.session && query.session !== "new" && !requested && <Feedback tone="warning">That session is unavailable for this job level.</Feedback>}
    {showForm && <TrainingSessionForm posting={posting} areas={page.areas} initial={editing} returnHref={returnHref}/>}
    {!showForm && <>
      <section className={styles.panel} aria-labelledby="upcoming-sessions-heading">
        <h3 id="upcoming-sessions-heading">Upcoming sessions</h3>
        {upcoming.length ? <ul className={styles.list}>{upcoming.map(row => <SessionItem key={row.id} posting={posting} row={row} now={now} editHref={editHref(row.id)} canManage={canEdit(row.divisionId)}/>)}</ul>
          : <div className={styles.empty}><CalendarDays size={28} aria-hidden="true"/><h3>No upcoming sessions</h3><p>{page.canManage ? "Schedule the next live session for your participants." : "Sessions scheduled for this job level will appear here."}</p></div>}
        {page.next && <Link href={listHref(page.next)}>Older sessions</Link>}
      </section>
      {past.length > 0 && <section className={styles.panel} aria-labelledby="past-sessions-heading">
        <h3 id="past-sessions-heading">Past and cancelled</h3>
        <ul className={styles.list}>{past.map(row => <SessionItem key={row.id} posting={posting} row={row} now={now} editHref={editHref(row.id)} canManage={canEdit(row.divisionId)}/>)}</ul>
      </section>}
    </>}
  </section>;
}
