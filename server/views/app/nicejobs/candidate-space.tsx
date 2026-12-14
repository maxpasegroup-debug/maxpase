import { LinkButton } from "@client/components/ui/link-button";
import { Progress, Card, CardBody } from "@client/components/ui/primitives";
import { dashboardRead, participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { dailyMentor, participantNextStep, trainingSession } from "@server/services/nicejobs/daily-mentor";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";
import type { PersonalVision } from "@server/services/nicejobs/candidate-vision";
import { participantLabels } from "@client/lib/participant-language";
import { durationInHours, hoursFromMinutes } from "@client/lib/daily-availability";
import { ArrowRight, Clock3, Flag, Sparkles } from "lucide-react";
import planning from "@client/app/app/nicejobs/participant-planning.module.css";
import styles from "@client/app/app/nicejobs/candidate-space.module.css";

type Preferences = { vision: PersonalVision | null; target: number | null; minutes?: number; journey: ReturnType<typeof journeyProfile> };

export async function CandidateSpace({ userId, base, worker, timezone, language, preferences, participantId, canLearn }: { userId: string; base: string; timezone: string; worker: boolean; language: string; participantId: string | null; canLearn?: boolean; preferences: Preferences }) {
  const data = await participantDashboard.candidateSpace(userId, { participantId, canLearn });
  const { action, workProgress } = await dailyMentor(userId, worker, data, preferences);
  const training = action.reference && ["train", "review", "wait"].includes(action.action)
    ? await dashboardRead(() => onboardingService.detail(userId, action.reference!, true, undefined, { today: true }), "workspace_training") : null;
  const session = training?.data ? trainingSession(training.data, preferences.vision?.dailyMinutes ?? preferences.minutes) : null;
  const applications = data.applications.data?.records ?? [];
  const words = participantLabels(language);
  const next = participantNextStep(base, action, worker, preferences.journey, preferences.target, applications.some(row => row.status === "OFFER_ACCEPTED"));
  const target = preferences.target ? new Intl.NumberFormat(language + "-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(preferences.target) : null;
  const progress = worker ? workProgress : training?.data ? {
    completed: training.data.orientation.completed + training.data.ojt.completed,
    total: training.data.orientation.required + training.data.ojt.required
  } : null;
  return <Card as="section" shadow="none" className={styles.panel}>
    <CardBody className={planning.guidance}>
      <div className={planning.guidanceCopy}>
        <p><Sparkles size={17} aria-hidden="true" />{words.mentor}</p>
        <h2>{next.title}</h2>
        <p>{next.description}</p>
        {!next.planning && progress && progress.total > 0 && <Progress label={worker ? "Today's completed and due tasks" : "Required training completed"} size="sm" value={progress.completed} maxValue={progress.total} valueLabel={progress.completed + " / " + progress.total} showValueLabel/>}
        <LinkButton href={next.href} radius="full" className={styles.panelAction} endContent={<ArrowRight size={17} />}>{next.button}</LinkButton>
      </div>
    </CardBody>
    {!next.planning && session && <CardBody className={styles.session}>
      <h3>{session.title}</h3>{session.feedback && <p>Reviewer feedback · {session.feedback}</p>}
      {session.lock ? <p>{session.lock}</p> : <ol>{session.steps.map(step => <li key={step.kind}><strong>{step.kind} · {durationInHours(step.minutes)}</strong><p>{step.text}</p></li>)}</ol>}
      {session.due && <small>Due {new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: training?.data?.today.timezone ?? timezone }).format(session.due)}</small>}
    </CardBody>}
    {(target || preferences.vision?.dailyMinutes) && <CardBody className={styles.session}>
      <dl className={styles.facts}>
        {target && <div><dt><Flag size={16}/>{words.goal}</dt><dd>{target}</dd></div>}
        {preferences.vision?.dailyMinutes && <div><dt><Clock3 size={16}/>{words.hours}</dt><dd>{hoursFromMinutes(preferences.vision.dailyMinutes)}</dd></div>}
      </dl>
    </CardBody>}
  </Card>;
}
