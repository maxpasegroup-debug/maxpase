import { employeeService } from "@server/services/nicejobs/employee";
import { workspaceAssignments } from "@server/services/nicejobs/participant-lead-assignments";
import { participantCalendar, type TimelineEntry } from "@client/lib/participant-calendar";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { applicationService } from "@server/services/nicejobs/applications";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "@server/services/portals/policy";
import type { OverviewPageProps } from "./overview-types";
import styles from "@client/app/app/nicejobs/overview.module.css";

type Props = {
  base: string;
  query: OverviewPageProps["query"];
  timezone: string;
  now: Date;
  entries: TimelineEntry[];
  partial?: boolean;
};
export function ActivityCalendar({ base, query, timezone, now, entries, partial }: Props) {
  const days = participantCalendar(now, timezone, entries);
  const selected = days.find((d) => d.day === query.day) ?? days[29];
  const week = Math.floor(days.indexOf(selected) / 7);
  const weekDays = days.slice(week * 7, (week + 1) * 7);
  const url = (day: string) => base + "?view=progress-30&day=" + day;
  const learningDays = days.filter((d) => d.entries.some((e) => e.kind === "Learning"));
  const label = (day: string) =>
    new Date(day + "T12:00:00Z").toLocaleDateString("en-IN", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.heading}>30-Day Progress</h1>
        <p>
          Recorded activity from {label(days[0].day)} to {label(days[29].day)} · {timezone}
        </p>
      </header>
      {partial && (
        <Feedback tone="warning">
          Some activity is unavailable. Open the original record for its latest status.
        </Feedback>
      )}
      <section className={styles.card}>
        <h2>Activity calendar</h2>
        <nav
          aria-label="Select activity date"
          className="grid grid-cols-5 gap-2 sm:grid-cols-7 lg:grid-cols-10"
        >
          {days.map((day) => (
            <Link
              key={day.day}
              href={url(day.day)}
              aria-current={day === selected ? "date" : undefined}
              className={day === selected ? styles.button : styles.secondary}
              aria-label={label(day.day) + ", " + day.entries.length + " activities"}
            >
              {label(day.day)}
            </Link>
          ))}
        </nav>
      </section>
      <section className={styles.card}>
        <h2>{label(selected.day)}</h2>
        {selected.entries.length ? (
          <ul>
            {selected.entries.map((e) => (
              <li key={e.id}>
                <Link href={e.href}>{e.title}</Link> · {e.kind}
              </li>
            ))}
          </ul>
        ) : (
          <p>No activity recorded for this date.</p>
        )}
        <div className={styles.actions}>
          <Link href={url(days[29].day)}>View today</Link>
          <Link href={base + "?view=missions"}>Continue a mission</Link>
        </div>
      </section>
      <section className={styles.card}>
        <h2>Weekly summary</h2>
        <p>
          {label(weekDays[0].day)} – {label(weekDays.at(-1)!.day)} ·{" "}
          {weekDays.reduce((n, d) => n + d.entries.length, 0)} recorded activities
        </p>
        <p>
          {learningDays.reduce((n, d) => n + d.entries.filter((e) => e.kind === "Learning").length, 0)} learning
          activities completed over {learningDays.length} days in this window.
        </p>
        <div className={styles.actions}>
          <Link href={base + "?view=monthly-review"}>Monthly performance</Link>
          <Link href={base + "?view=mentor"}>Ask Mentor</Link>
        </div>
      </section>
    </div>
  );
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
      partial={
        performance?.status === "UNAVAILABLE" ||
        performance?.data?.tasks.length === 501 ||
        performance?.data?.admissions.length === 501 ||
        learning.status === "UNAVAILABLE" ||
        applications.status === "UNAVAILABLE" ||
        applications.data?.hasMore ||
        learning.data?.length === 501
      }
    />
  );
}
