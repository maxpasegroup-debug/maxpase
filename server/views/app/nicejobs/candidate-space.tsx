import { Image } from "@client/components/ui/media";
import { LinkButton } from "@client/components/ui/link-button";
import { Feedback } from "@client/components/ui/feedback";
import { Progress, Card, CardBody, CardHeader } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { cache } from "react";
import { learningPercent } from "@client/lib/nicejobs-dashboard";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { dailyMentor, participantNextStep, trainingSession } from "@server/services/nicejobs/daily-mentor";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";
import type { PersonalVision } from "@server/services/nicejobs/candidate-vision";
import { participantLabels, participantPlanCopy } from "@client/lib/participant-language";
import { durationInHours, hoursFromMinutes } from "@client/lib/daily-availability";
import { ArrowRight, ArrowUpRight, BookOpenCheck, BriefcaseBusiness, CalendarDays, Clock3, Fingerprint, Flag, ShieldCheck, Sparkles, Target } from "lucide-react";
import { participantDashboard, type DashboardResult } from "@server/services/nicejobs/participant-dashboard";
import { applicationStage } from "@client/lib/nicejobs-application-stage";
import planning from "@client/app/app/nicejobs/participant-planning.module.css";
import styles from "@client/app/app/nicejobs/candidate-space.module.css";

function State({ result, empty }: { result: DashboardResult<unknown>; empty: string }) {
  return <Feedback className={styles.state}>{result.status === "UNAVAILABLE" ? "Your records are temporarily unavailable. Reload to try again." : result.status === "UNAUTHORIZED" ? "These records are not available to your account." : empty}</Feedback>;
}

type Preferences = { vision: PersonalVision | null; target: number | null; minutes?: number; journey: ReturnType<typeof journeyProfile> };

// Today and My Plan use the same guidance within this authenticated server render.
const readGuidance = cache(async (userId: string, worker: boolean, participantId: string | null, canLearn: boolean | undefined, preferences: Preferences) => {
  const data = await participantDashboard.candidateSpace(userId, { participantId, canLearn });
  const { action, workProgress } = await dailyMentor(userId, worker, data, preferences);
  const training = action.reference && ["train", "review", "wait"].includes(action.action)
    ? await dashboardRead(() => onboardingService.detail(userId, action.reference!, true, undefined, { today: true }), "workspace_training") : null;
  const session = training?.data ? trainingSession(training.data, preferences.vision?.dailyMinutes ?? preferences.minutes) : null;
  return { data, action, session, training, workProgress };
});

export async function CandidateSpace({ userId, base, name, worker = false, timezone, language, preferences, participantId, canLearn, planOnly = false }: { userId: string; base: string; name?: string; timezone: string; worker?: boolean; language: string; planOnly?: boolean; participantId: string | null; canLearn?: boolean; preferences: Preferences }) {
  const { data, action, session, training, workProgress } = await readGuidance(userId, worker, participantId, canLearn, preferences);
  const applications = data.applications.data?.records ?? [];
  const learning = data.learning.data?.records ?? [];
  const words = participantLabels(language);
  const link = (view: string) => `${base}?view=${view}`;
  const next = participantNextStep(base, action, worker, preferences.journey, preferences.target, applications.some(row => row.status === "OFFER_ACCEPTED"));
  const copy = participantPlanCopy(language);
  const now = new Date();
  const target = preferences.target ? new Intl.NumberFormat(language + "-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(preferences.target) : null;
  const progress = worker ? workProgress : training?.data ? {
    completed: training.data.orientation.completed + training.data.ojt.completed,
    total: training.data.orientation.required + training.data.ojt.required
  } : null;
  const guidance = <Card as="section" shadow="none" className={planOnly ? styles.panel : styles.feature}>
    <CardBody className={planOnly ? planning.guidance : styles.featureBody}>
      {!planOnly && <Image alt="" src="/images/nicejobs-cinematic-hero.webp" fill sizes="(max-width: 680px) 100vw, 60vw" className={styles.featurePhoto} />}
      <div className={planOnly ? planning.guidanceCopy : styles.featureCopy}>
        <p className={styles.eyebrow}><Sparkles size={17} aria-hidden="true" />{words.mentor}</p>
        <h2>{next.title}</h2>
        <p className={styles.detail}>{next.description}</p>
        {!next.planning && progress && progress.total > 0 && <Progress label={worker ? "Today's completed and due tasks" : "Required training completed"} size="sm" value={progress.completed} maxValue={progress.total} valueLabel={progress.completed + " / " + progress.total} showValueLabel/>}
        <LinkButton href={next.href} radius="full" className={planOnly ? styles.panelAction : styles.primary} endContent={<ArrowRight size={17} />}>{next.button}</LinkButton>
      </div>
    </CardBody>
    {!next.planning && session && <CardBody className={styles.session}>
      <h3>{session.title}</h3>{session.feedback && <p>Reviewer feedback · {session.feedback}</p>}
      {session.lock ? <p>{session.lock}</p> : <ol>{session.steps.map(step => <li key={step.kind}><strong>{step.kind} · {planOnly ? durationInHours(step.minutes) : step.minutes + " min"}</strong><p>{step.text}</p></li>)}</ol>}
      {session.due && <small>Due {new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: training?.data?.today.timezone ?? timezone }).format(session.due)}</small>}
    </CardBody>}
    {planOnly && (target || preferences.vision?.dailyMinutes) && <CardBody className={styles.session}>
      <dl className={styles.facts}>
        {target && <div><dt><Flag size={16}/>{words.goal}</dt><dd>{target}</dd></div>}
        {preferences.vision?.dailyMinutes && <div><dt><Clock3 size={16}/>{words.hours}</dt><dd>{hoursFromMinutes(preferences.vision.dailyMinutes)}</dd></div>}
      </dl>
    </CardBody>}
  </Card>;
  if (planOnly) return guidance;

  const plan = <Card as="section" shadow="none" className={styles.panel}>
    <CardHeader className={styles.panelHead}><span className={styles.icon}><Target size={21} /></span><h2>{words.plan}</h2>
      <LinkButton prefetch={false} href={link("vision")} isIconOnly variant="light" radius="full" aria-label={words.plan}><ArrowUpRight size={19} /></LinkButton>
    </CardHeader>
    <CardBody className={styles.planBody}>
      <p className={styles.planIntro}>{preferences.vision?.outcome || copy.intro}</p>
      <dl className={styles.facts}>
        <div><dt><Flag size={16} />{words.goal}</dt><dd>{target ?? "—"}</dd></div>
        <div><dt><Clock3 size={16} />{words.hours}</dt><dd>{hoursFromMinutes(preferences.vision?.dailyMinutes) || "—"}</dd></div>
      </dl>
    </CardBody>
  </Card>;

  return <div className={styles.space}>
    <header className={styles.heading}><div><h1>{words.today}</h1><p>{name}{data.participantId.data && <span><Fingerprint size={15} />{data.participantId.data}</span>}</p></div>
      <time dateTime={now.toISOString()}><CalendarDays size={16} />{new Intl.DateTimeFormat(language, { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: timezone }).format(now)}</time>
    </header>
    <div className={styles.lead}>{guidance}{plan}</div>
    <div className={styles.panels}>
      <Card as="section" shadow="none" aria-labelledby="space-jobs" className={styles.panel}>
        <CardHeader className={styles.panelHead}><span className={styles.icon}><BriefcaseBusiness size={21} /></span><h2 id="space-jobs">{words.records}</h2>
          <LinkButton prefetch={false} isIconOnly href={link("my-applications")} variant="light" radius="full" aria-label={words.records}><ArrowUpRight size={19} /></LinkButton>
        </CardHeader>
        <CardBody className={styles.panelBody}>
          {!applications.length ? <div className={styles.empty}><State result={data.applications} empty="No jobs in your workspace yet. When you start an application, it will appear here." /></div> :
            applications.map(application => <article key={application.reference} className={styles.item}>
              <div><h3>{application.title}</h3><p>{application.company} / {application.division}</p></div>
              <span className={styles.status}>{applicationStage(application.status)} · {application.status.replaceAll("_", " ").toLowerCase()}</span>
              <p>{application.nextStep}</p><Link prefetch={false} href={link("job-space") + "&reference=" + encodeURIComponent(application.reference)}>View job space <ArrowRight size={15}/></Link>
            </article>)}
          {data.applications.data?.hasMore && <Link prefetch={false} href={link("my-applications")}>View all applications <ArrowRight size={15}/></Link>}
          <LinkButton prefetch={false} variant="flat" radius="full" className={styles.panelAction} href={link("opportunities")} endContent={<ArrowRight size={15}/>}>{words.explore}</LinkButton>
        </CardBody>
      </Card>
      <Card as="section" shadow="none" aria-labelledby="space-learning" className={styles.panel}>
        <CardHeader className={styles.panelHead}><span className={styles.icon}><BookOpenCheck size={21} /></span><h2 id="space-learning">{words.learn}</h2>
          <LinkButton prefetch={false} href={link("my-onboarding")} variant="light" isIconOnly radius="full" aria-label={words.learn}><ArrowUpRight size={19} /></LinkButton>
        </CardHeader>
        <CardBody className={styles.panelBody}>
          {!learning.length ? <div className={styles.empty}>{data.learning.status === "UNAUTHORIZED" && !applications.some(a => a.status === "OFFER_ACCEPTED") ? <p>{copy.learnGate}</p> : <State result={data.learning} empty="No training enrollment yet. Accepted offers still require explicit enrollment." />}</div> :
            learning.map(record => <article key={record.id} className={styles.item}><h3>{record.title}</h3><p>{record.status.replaceAll("_", " ")} / {record.attention.replaceAll("_", " ")}</p>
              {(["orientation", "ojt"] as const).map(phase => {
                const { completed, required } = record[phase];
                const percent = learningPercent(completed, required, record.configuration[phase]);
                return percent === null ? null : <Progress key={phase} size="sm" color="primary" value={percent}
                  label={phase === "orientation" ? "Orientation" : "On-the-job practice"} showValueLabel valueLabel={`${completed} / ${required}`} />;
              })}
              <Link prefetch={false} href={link("job-space") + "&reference=" + encodeURIComponent(record.reference)}>{words.next} <ArrowRight size={15} /></Link></article>)}
          <LinkButton prefetch={false} href={link(worker ? "my-day" : "my-onboarding")} variant="flat" radius="full" className={styles.panelAction} endContent={<ArrowRight size={15} />}>{worker ? words.today : words.learn}</LinkButton>
        </CardBody>
      </Card>
    </div>
    <p className={styles.boundary}><ShieldCheck size={17} />An application, approved offer or training enrollment does not grant work access. Work tools open only after separate authorized activation.</p>
  </div>;
}
