import { PlanningHeading } from "./planning-summary";
import { employeeService } from "@server/services/nicejobs/employee";
import { workspaceAssignments } from "@server/services/nicejobs/participant-lead-assignments";
import { participantCalendar, type TimelineEntry } from "@client/lib/participant-calendar";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { applicationService } from "@server/services/nicejobs/applications";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "@server/services/portals/policy";
import type { OverviewPageProps } from "./overview-types";
import {
  ArrowDown, ArrowRight, ArrowUpRight, BookOpen, CalendarCheck2, ChevronLeft,
  CheckCheck, ChevronRight, ClipboardList, Clock3, FileText, ListTodo, UserCheck,
} from "lucide-react";
import styles from "@client/app/app/nicejobs/participant-calendar.module.css";

type Props = {
  base: string;
  query: OverviewPageProps["query"];
  timezone: string;
  now: Date;
  entries: TimelineEntry[];
  partial?: boolean;
  unavailable?: boolean;
};
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" });
const dayAndMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const entryIcons = {
  Learning: BookOpen, Application: FileText, Admission: UserCheck,
  Assignment: ClipboardList, Work: CheckCheck, Due: Clock3,
};
function civilDate(day: string) { return new Date(day + "T12:00:00Z"); }
function activityCount(count: number) { return count === 1 ? "1 activity" : count + " activities"; }

export function ActivityCalendar({ base, query, timezone, now, entries, partial, unavailable }: Props) {
  const days = participantCalendar(now, timezone, entries);
  const today = days[days.length - 1];
  const selected = days.find(day => day.day === query.day) ?? today;
  const start = civilDate(days[0].day);
  const end = civilDate(today.day);
  const selection = civilDate(selected.day);
  const firstColumn = (start.getUTCDay() + 6) % 7;
  const weekStart = days.indexOf(selected) - (selection.getUTCDay() + 6) % 7;
  const week = days.slice(Math.max(0, weekStart), weekStart + 7);
  const weeklyCount = week.reduce((sum, day) => sum + day.entries.length, 0);
  const activeDays = days.filter(day => day.entries.length > 0);
  const latestActive = activeDays.at(-1);
  const total = days.reduce((sum, day) => sum + day.entries.length, 0);
  const learningDays = days.map(day => day.entries.filter(entry => entry.kind === "Learning").length);
  const peak = Math.max(1, ...days.map(day => day.entries.length));
  const selectedIndex = days.indexOf(selected);
  const incomplete = partial || unavailable;
  const url = (day: string) => base + "?view=progress-30&day=" + day;
  const range = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(start, end);

  return <div className={styles.page}>
    <PlanningHeading title="30-Day Progress" context={range + " · " + timezone.replaceAll("_", " ")}
      controls={<Link className={styles.reportLink} href={base + "?view=monthly-review&month=" + selected.day.slice(0, 7)}>Monthly review <ArrowUpRight size={16} aria-hidden="true"/></Link>}/>
    {incomplete && <Feedback tone="warning">{unavailable ? <>Some activity could not be loaded. <Anchor href={url(selected.day)}>Retry activity</Anchor></>
      : "Some activity is unavailable in this summary. Open the source for the full history."}</Feedback>}

    <section aria-label="30-day activity summary" className={styles.summary}>
      <dl className={styles.metrics}>
        <div><dt>Recorded activities</dt><dd>{incomplete && !total ? "—" : total}</dd></div>
        <div><dt>Active days</dt><dd>{incomplete && !total ? "—" : activeDays.length}<small> / 30</small></dd></div>
        <div><dt>Learning completions</dt><dd>{incomplete && !learningDays.some(Boolean) ? "—" : learningDays.reduce((sum, count) => sum + count, 0)}</dd></div>
      </dl>
      <figure className={styles.chart}>
        <figcaption>Daily activity</figcaption>
        <div className={styles.bars} aria-hidden="true">{days.map(day =>
          <span key={day.day} data-active={day.entries.length > 0 || undefined}
            style={{ height: day.entries.length ? (day.entries.length / peak * 100) + "%" : undefined }}/>)}</div>
        <div className={styles.axis} aria-hidden="true"><span>{shortDate.format(start)}</span><span>{shortDate.format(end)}</span></div>
      </figure>
    </section>

    <div className={styles.panels}>
      <section aria-labelledby="activity-calendar-title" className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 id="activity-calendar-title">Activity calendar</h2>
          <Link className={styles.todayLink} href={url(today.day)} prefetch={false} scroll={false}>Today</Link>
        </div>
        <div className={styles.calendarBody}>
          <div className={styles.weekdays} aria-hidden="true">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
          <nav className={styles.days} aria-label="Select activity date">
            {days.map((day, index) => {
              const date = civilDate(day.day);
              const count = day.entries.length;
              const isToday = day.day === today.day;
              const label = fullDate.format(date) + (isToday ? ", today" : "") + ", " + (incomplete && !count ? "no loaded activity" : activityCount(count));
              return <Link key={day.day} href={url(day.day)} prefetch={false} scroll={false}
                className={styles.day} aria-label={label} title={label}
                aria-current={selected.day === day.day ? "date" : undefined}
                data-active={count > 0 || undefined} data-today={isToday || undefined}
                style={index === 0 ? { gridColumnStart: firstColumn + 1 } : undefined}>
                <span>{date.getUTCDate()}{(index === 0 || date.getUTCDate() === 1) &&
                  <small>{date.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</small>}</span>
                <i className={styles.dot} aria-hidden="true"/>
              </Link>;
            })}
          </nav>
          <div className={styles.calendarKey}>
            <div className={styles.legend} aria-hidden="true"><span><i/>Recorded activity</span><span><i/>Selected</span></div>
            <Anchor className={styles.jump} href="#daily-activity">View day’s activity <ArrowDown size={13} aria-hidden="true"/></Anchor>
          </div>
        </div>
        <div className={styles.week}>
          <div><strong>Weekly summary</strong><span>{shortDate.format(civilDate(week[0].day))} – {shortDate.format(civilDate(week[week.length - 1].day))}</span></div>
          <b>{incomplete ? (weeklyCount ? activityCount(weeklyCount) + " loaded" : "No records loaded") : activityCount(weeklyCount)}</b>
        </div>
      </section>

      <section aria-labelledby="selected-activity-title" className={styles.panel} id="daily-activity" tabIndex={-1}>
        <div className={styles.agendaHead}>
          <span className={styles.dateTile} aria-hidden="true">
            <small>{selection.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</small>
            <strong>{selection.getUTCDate()}</strong>
          </span>
          <div><p>{selection.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })}</p>
            <h2 id="selected-activity-title" aria-live="polite">{dayAndMonth.format(selection)}</h2></div>
        </div>
        <nav className={styles.adjacent} aria-label="Browse nearby dates">
          {selectedIndex > 0 && <Link href={url(days[selectedIndex-1].day)} prefetch={false} scroll={false}><ChevronLeft size={15} aria-hidden="true"/>Previous day</Link>}
          {selectedIndex < days.length-1 && <Link href={url(days[selectedIndex+1].day)} prefetch={false} scroll={false}>Next day<ChevronRight size={15} aria-hidden="true"/></Link>}
        </nav>
        <div className={styles.agendaBody}>
          <h3>Day’s activity {(!incomplete || selected.entries.length > 0) && <span>{selected.entries.length}</span>}</h3>
          {selected.entries.length ? <ul className={styles.entries}>
            {selected.entries.map(entry => {
              const Icon = entryIcons[entry.kind];
              return <li key={entry.kind + "-" + entry.id}><Link className={styles.entry} href={entry.href}>
                <span className={styles.entryIcon} data-kind={entry.kind}><Icon size={17} aria-hidden="true"/></span>
                <span className={styles.entryCopy}><small>{entry.kind}</small><strong>{entry.title}</strong></span>
                <ChevronRight size={16} aria-hidden="true"/>
              </Link></li>;
            })}
          </ul> : <div className={styles.empty}>
            <span className={styles.emptyIcon}><CalendarCheck2 size={25} aria-hidden="true"/></span>
            <p>{incomplete ? "No entries for this date in the loaded records." : "No activity recorded for this date."}</p>
            {latestActive && <Link href={url(latestActive.day)} scroll={false} prefetch={false}>View latest active day <ArrowRight size={14} aria-hidden="true"/></Link>}
          </div>}
        </div>
        <div className={styles.footerLinks}>
          <Link href={base + "?view=missions"}><ListTodo size={16} aria-hidden="true"/>Continue a mission</Link>
        </div>
      </section>
    </div>
  </div>;
}

export async function ParticipantCalendar({ userId, context, base, query, worker }: OverviewPageProps) {
  const now = new Date();
  const since = new Date(now.getTime() - 31 * 86400000);
  const [applications, learning, performance] = await Promise.all([
    dashboardRead(() => applicationService.list(userId, true, { limit: 100, recent: true })),
    dashboardRead(() =>
      prisma.$transaction(async (tx) => {
        const scope = await requirePortalAccess(tx, userId, "jobs");
        await scope.ctx.requireAccess("nicejobs.onboarding.self", { organizationId: scope.divisionId });
        return tx.niceJobsTrainingProgress.findMany({
          where: {
            onboarding: { application: { companyId: scope.companyId, candidateId: scope.ctx.user!.personId! } },
            OR: [{ completedAt: { gte: since } }, { completedAt: null, dueAt: { gte: since, lte: now } }],
          },
          select: {
            id: true,
            phase: true,
            key: true,
            dueAt: true,
            completedAt: true,
            onboarding: { select: { application: { select: { reference: true } } } },
          },
          take: 501,
          orderBy: { id: "desc" },
        });
      }),
    ),
    worker
      ? dashboardRead(() =>
          prisma.$transaction(async (tx) => {
            const employee = employeeService.internal,
              scope = await employee.boundary(tx, userId);
            const assignments = await workspaceAssignments(tx, employee, scope);
            const leads = assignments.filter((a) =>
              scope.ctx.organizationIds("nicejobs.lead.self.read").includes(a.divisionId),
            );
            const tasks = await tx.task.findMany({
              where: {
                AND: [
                  { OR: assignments.map((a) => employee.taskWhere(scope, a)) },
                  {
                    OR: [
                      { completionDate: { gte: since } },
                      { status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] }, dueDate: { gte: since, lte: now } },
                    ],
                  },
                ],
              },
              select: { id: true, title: true, dueDate: true, completionDate: true },
              orderBy: { id: "desc" },
              take: 501,
            });
            const admissions = await tx.niceJobsAdmission.findMany({
              where: {
                companyId: scope.company.id,
                referral: { assignmentId: { in: leads.map((a) => a.id) } },
                OR: [{ verifiedAt: { gte: since } }, { recordedAt: { gte: since } }],
              },
              select: {
                id: true,
                status: true,
                verifiedAt: true,
                recordedAt: true,
                referral: { select: { assignmentId: true } },
              },
              orderBy: { recordedAt: "desc" },
              take: 501,
            });
            return { tasks, admissions };
          }),
        )
      : null,
  ]);
  const entries: TimelineEntry[] = (applications.data?.records ?? [])
    .filter((a) => a.submittedAt)
    .map((a) => ({
      id: a.reference,
      at: a.submittedAt!.toISOString(),
      kind: "Application",
      title: a.title + " · submitted",
      href: base + "?view=my-applications&reference=" + encodeURIComponent(a.reference),
    }));
  for (const a of learning.data?.slice(0, 500) ?? [])
    entries.push({
      id: a.id,
      at: (a.completedAt ?? a.dueAt)!.toISOString(),
      kind: a.completedAt ? "Learning" : "Due",
      title: a.phase + " · " + a.key,
      href: base + "?view=my-onboarding&reference=" + encodeURIComponent(a.onboarding.application.reference),
    });
  for (const t of performance?.data?.tasks.slice(0, 500) ?? [])
    entries.push({
      id: t.id,
      at: (t.completionDate ?? t.dueDate)!.toISOString(),
      kind: t.completionDate ? "Work" : "Due",
      title: t.title,
      href: base + "?view=mission-details&task=" + encodeURIComponent(t.id),
    });
  for (const a of performance?.data?.admissions.slice(0, 500) ?? [])
    entries.push({
      id: a.id,
      at: (a.verifiedAt ?? a.recordedAt).toISOString(),
      kind: "Admission",
      title: "Admission · " + a.status.toLowerCase(),
      href:
        base +
        "?" +
        new URLSearchParams({
          view: "admission-tracker",
          admissionId: a.id,
          opportunity: a.referral.assignmentId,
        }),
    });
  return (
    <ActivityCalendar
      {...{ base, query, now, entries }}
      timezone={context.account.timezone}
      unavailable={performance?.status === "UNAVAILABLE" || learning.status === "UNAVAILABLE" || applications.status === "UNAVAILABLE"}
      partial={
        performance?.data?.tasks.length === 501 ||
        performance?.data?.admissions.length === 501 ||
        applications.data?.hasMore ||
        learning.data?.length === 501
      }
    />
  );
}
