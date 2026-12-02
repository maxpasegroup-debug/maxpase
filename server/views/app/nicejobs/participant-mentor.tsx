import { z } from "zod";
import { Disclosure } from "@client/components/ui/disclosure";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { practiceTopic } from "@server/services/nicejobs/participant-practice";
import { employeeService } from "@server/services/nicejobs/employee";
import {
  currentEarningsMonth,
  readMonthlyEarnings,
  formatOverviewMoney,
} from "@server/services/nicejobs/overview-progress";
import { randomUUID } from "node:crypto";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { ApplicantSiaGuide } from "@client/app/app/nicejobs/applicant-sia-guide";
import { TaraTranscript } from "@client/app/app/nicejobs/tara-transcript";
import { siaService } from "@server/services/sia/service";
import { applicationService } from "@server/services/nicejobs/applications";
import { dailyMentor, participantNextStep } from "@server/services/nicejobs/daily-mentor";
import { dashboardRead, participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { EmployeeWorkspace } from "./employee-workspace";
import type { OverviewPageProps } from "./overview-types";
import styles from "@client/app/app/nicejobs/overview.module.css";

export async function ParticipantMentor(props: OverviewPageProps) {
  const { userId, context, realm, base, worker, query } = props;
  const space = await participantDashboard.candidateSpace(userId, {
    participantId: context.account.participantId,
    canLearn: context.navigation.data?.training.own,
  });
  const recommendation = await dailyMentor(userId, worker, space, {
    target: context.account.target,
    vision: context.account.vision,
    minutes: context.account.journey.preferences?.minutes,
  });
  const { action } = recommendation;
  const next = participantNextStep(base, action, worker, context.account.journey, context.account.target, !!space.applications.data?.records.some(row => row.status === "OFFER_ACCEPTED"));
  const reference =
    typeof query.reference === "string" ? query.reference : space.applications.data?.records[0]?.reference;
  const app =
    !worker && reference ? await dashboardRead(() => applicationService.detail(userId, reference, true)) : null;
  const thread = z.string().uuid().safeParse(query.thread).data;
  const audience = worker
    ? { audience: "WORKER" }
    : app?.data
      ? { audience: "APPLICANT", reference: app.data.reference }
      : null;
  const history = audience ? await dashboardRead(() => siaService.threadHistory(userId, audience)) : null;
  const link = (extra: Record<string, string>) =>
    base + "?" + new URLSearchParams({ view: "mentor", ...(reference ? { reference } : {}), ...extra });
  const training =
    typeof query.activity === "string" && reference
      ? await dashboardRead(() =>
          onboardingService.detail(userId, reference, true, undefined, {
            activityId: query.activity as string,
          }),
        )
      : null;
  const activity = training?.data?.progress.find(
    (r) => r.id === query.activity && (r.actionable || r.completedAt),
  );
  const task =
    typeof query.task === "string" && worker
      ? await dashboardRead(() => employeeService.ownTask(userId, query.task as string))
      : null;
  const practiceContext = new URLSearchParams({ view: "practice-room" });
  const ownEnrollment = space.learning.data?.records.find(row => row.reference === reference && row.status !== "CANCELLED");
  const practiceReference = (activity ? training?.data?.reference : undefined) ?? ownEnrollment?.reference
    ?? app?.data?.reference ?? (worker && typeof query.reference === "string" ? query.reference : undefined);
  if (task?.data) practiceContext.set("topic", practiceTopic(task.data.opportunityCode));
  else if (practiceReference) practiceContext.set("reference", practiceReference);
  const wallet = context.navigation.data?.canReadOwnWallet
    ? await dashboardRead(() => readMonthlyEarnings(userId, currentEarningsMonth(context.account.planTimezone)))
    : null;
  const chat = app?.data
    ? await dashboardRead(async () => ({
        access: await siaService.applicantAvailability(userId, app.data.reference),
        turns: await siaService.transcript(userId, {
          audience: "APPLICANT",
          reference: app.data.reference,
          thread,
        }),
      }))
    : null;
  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.heading}>AI Mentor</h1>
        <p>Plan your next activity, review guidance or rehearse a conversation.</p>
      </header>
      <section className={styles.card}>
        <h2>Your next step</h2>
        <p>{next.title}</p>
        <div className={styles.actions}>
          <Link href={next.href}>{next.button}</Link>
          <Link href={base + "?" + practiceContext}>Start practice</Link>
          <Link href={base + "?view=worker-help&topic=request"}>Contact human support</Link>
        </div>
      </section>
      {(activity || task?.data) && (
        <section className={styles.card}>
          <h2>Guidance for this mission</h2>
          <strong>{activity?.title ?? task?.data?.task.title}</strong>
          <p>
            {activity?.expectedOutcome ??
              task?.data?.task.description ??
              "Review the instructions and evidence requirements before submitting."}
          </p>
          <Link
            href={
              base +
              "?" +
              new URLSearchParams(
                activity
                  ? { view: "mission-details", reference: reference!, activity: activity.id }
                  : { view: "mission-details", task: task!.data!.task.id },
              )
            }
          >
            Return to mission
          </Link>
        </section>
      )}
      <section className={styles.card}>
        <h2>Your planning context</h2>
        <p>
          {context.account.target
            ? "Monthly target · " + formatOverviewMoney(BigInt(context.account.target) * 100n)
            : "Choose a monthly target to plan your activities."}
        </p>
        {wallet?.data && (
          <p>
            {wallet.data.admissions} verified admissions this month ·{" "}
            {wallet.data.earnedMinor == null
              ? "Entitlement unavailable"
              : formatOverviewMoney(wallet.data.earnedMinor) + " recorded"}
          </p>
        )}
        {space.learning.data && (
          <p>
            {space.learning.data.records.filter((r) => r.status === "READY").length} ready among your recent
            training records.
          </p>
        )}
        <div className={styles.actions}>
          <Link href={base + "?view=vision"}>Plan my target</Link>
          <Link href={base + "?view=admission-tracker"}>Review follow-ups</Link>
          <Link href={base + "?view=missions"}>Open missions</Link>
        </div>
      </section>
      {audience && (
        <div className={styles.actions}>
          {!worker && chat?.data?.access.available && (
            <Link href={link({ thread: randomUUID() })}>New conversation</Link>
          )}
          {history?.data?.length ? (
            <Disclosure title="Conversation history">
              {history.data.map((item) => (
                <p key={item.thread}>
                  <Link href={link(item.thread ? { thread: item.thread } : {})}>
                    {item.at.toLocaleString("en-IN", { timeZone: context.account.timezone })} ·{" "}
                    {context.account.timezone}
                  </Link>
                </p>
              ))}
            </Disclosure>
          ) : null}
        </div>
      )}
      {worker ? (
        <EmployeeWorkspace {...props} query={{ ...query, thread, view: "worker-sia" }} />
      ) : (
        <>
          {!!space.applications.data?.records.length && (
            <nav className={styles.actions} aria-label="Choose application">
              {space.applications.data.records.map((a) => (
                <Link
                  key={a.reference}
                  href={base + "?view=mentor&reference=" + encodeURIComponent(a.reference)}
                  aria-current={a.reference === reference ? "page" : undefined}
                >
                  {a.title}
                </Link>
              ))}
            </nav>
          )}
          {app?.data && chat?.data ? (
            <section className={styles.card}>
              <ApplicantSiaGuide
                key={thread ?? reference}
                thread={thread}
                realm={realm}
                reference={app.data.reference}
                available={chat.data.access.available}
                idempotencyKey={randomUUID()}
              />
              <TaraTranscript turns={chat.data.turns} />
            </section>
          ) : (
            <Feedback>
              {reference
                ? "Application guidance is unavailable for this record."
                : "Personal application guidance opens when you have an application. Your daily next step is available above."}
            </Feedback>
          )}
        </>
      )}
    </div>
  );
}
