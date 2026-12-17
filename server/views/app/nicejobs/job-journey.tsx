import { BookOpen, ChevronRight } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { advisorTraining } from "@server/services/nicejobs/advisor-training";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import styles from "@client/app/app/nicejobs/job-space.module.css";

type JobPath = Awaited<ReturnType<typeof advisorTraining.journeys>>[number];

export function jobJourneyHref(base: string, reference: string, position?: number) {
  const params = new URLSearchParams({ view: "job-space", reference, tab: "journey" });
  if (position !== undefined) params.set("level", String(position));
  return base + "?" + params;
}

function LevelLinks({ base, job, current }: { base: string; job: JobPath; current?: number }) {
  return job.levels.length ? <ol className={styles.levelLinks}>
    {job.levels.map(level => <li key={level.position}>
      <Link href={jobJourneyHref(base, job.reference, level.position)} aria-current={level.position === current ? "page" : undefined}>
        <span className={styles.levelNumber}>Level {level.position}</span>
        <strong>{level.title}</strong>
        <small>{level.lessons} {level.lessons === 1 ? "lesson" : "lessons"}<ChevronRight size={14} aria-hidden="true"/></small>
      </Link>
    </li>)}
  </ol> : <p>Your admin hasn’t published journey levels for this job yet.</p>;
}

export async function JoinedJobJourneys({ userId, base }: { userId: string; base: string }) {
  const result = await dashboardRead(() => advisorTraining.journeys(userId));
  if (result.status === "UNAVAILABLE") return <Feedback>Your job journeys could not be loaded. Refresh to try again.</Feedback>;
  if (!result.data?.length) return null;
  return <div className={styles.jobPaths}>{result.data.map(job => <section key={job.reference}>
    <h3><Link href={jobJourneyHref(base, job.reference)}>{job.title}<ChevronRight size={16} aria-hidden="true"/></Link></h3>
    <LevelLinks base={base} job={job}/>
  </section>)}</div>;
}

export async function JobJourney({ userId, base, reference, query }: {
  userId: string; base: string; reference: string; query: Record<string, string | string[] | undefined>;
}) {
  const result = await dashboardRead(() => advisorTraining.journeys(userId, reference));
  const job = result.data?.[0];
  if (!job) return <Feedback>{result.status === "UNAVAILABLE" ? "Your job journey could not be loaded. Refresh to try again." : "This job journey is unavailable for your account."}</Feedback>;
  const selected = query.level === undefined ? job.levels[0] : job.levels.find(item => String(item.position) === query.level);
  const lessons = selected && await (await import("./advisor-training")).AdvisorAssignedLessons({
    userId, base, query, level: { reference, position: selected.position },
  });
  return <section className={styles.jobPaths} aria-labelledby="job-journey-heading">
    <h2 id="job-journey-heading"><BookOpen size={20} aria-hidden="true"/>Job lessons</h2>
    <LevelLinks base={base} job={job} current={selected?.position}/>
    {selected ? <section className={styles.levelContent}>
      <h3>Level {selected.position} · {selected.title}</h3>
      {lessons}
    </section> : query.level && <Feedback>Choose a published level for this job.</Feedback>}
  </section>;
}
