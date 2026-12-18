import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { trainingSessions } from "@server/services/nicejobs/training-sessions";
import type { OverviewPageProps } from "./overview-types";
import { ShareResources } from "./share-resources";
import { LessonProgress } from "./lesson-progress";
import { JobLeads } from "./job-leads";
import { UpcomingSessions } from "./level-live-sessions";
import { Anchor, Link } from "@client/components/ui/navigation";
import { isJobLevelTool, jobLevelLabels } from "@client/lib/nicejobs-dashboard";
import { Feedback } from "@client/components/ui/feedback";
import { jobLevelHref } from "./job-levels-home";
import styles from "@client/app/app/nicejobs/overview-journey.module.css";

export async function LevelToolContent({ props, level }: { props: OverviewPageProps; level: ParticipantLevel }) {
  if (!isJobLevelTool(props.view) || props.view === "job-details") return null;
  const title = jobLevelLabels[props.view];
  const href = jobLevelHref(props.base, level);
  const key = level.jobKey;
  if (level.status === "Locked" || level.status === "Coming soon" || !key)
    return <section className={styles.panel}><h1>{title}</h1>
      <p>{props.view === "lessons" ? "Complete the unlock requirements to start these lessons." : "Unlock this level to use its tools."}</p><Link href={href}>View requirements</Link></section>;
  if (props.view === "lessons") {
    const { userId, base, query } = props;
    if (typeof query.material === "string") {
      const { JobMaterialDetail } = await import("./posting-materials");
      return JobMaterialDetail({ userId, base, view: "training-resources", application: { jobKey: key },
        material: query.material, job: key,
        origin: typeof query.lesson === "string" ? { lesson: query.lesson.slice(0, 100) } : undefined });
    }
    const { loadAdvisorLessons } = await import("./advisor-training");
    const lessons = await loadAdvisorLessons({ userId, base, query, level: { jobKey: key }, returnHref: href + "&tool=lessons" });
    return <section id="job-lessons" className={styles.panel}><h1>Lessons</h1>
      {level.learning && <LessonProgress study={level.learning} timezone={props.context.account.planTimezone || "Asia/Kolkata"}/>}
      {lessons.content ?? <p>No lessons have been published for this job yet.</p>}
    </section>;
  }
  if (props.view === "live-sessions") {
    const versionId = level.job?.id;
    const schedule = href + "&tool=live-sessions";
    const after = typeof props.query.sessionAfter === "string" ? props.query.sessionAfter : undefined;
    const pageSize = 6;
    const page = versionId && await dashboardRead(() => trainingSessions.upcoming(props.userId, pageSize + 1,
      { key, versionId }, after), "workspace_training");
    if (!page || page.status !== "AVAILABLE") return <section className={styles.panel}><h1>{title}</h1>
      {page && page.status === "UNAUTHORIZED" ? <Feedback>Live sessions are unavailable for this level. <Link href={href}>View level</Link></Feedback> :
        <Feedback>Live sessions could not be loaded. <Anchor href={schedule}>Try again</Anchor></Feedback>}
    </section>;
    const next = page.data.length > pageSize ? schedule + "&sessionAfter=" + encodeURIComponent(page.data[pageSize - 1].id) : undefined;
    return <UpcomingSessions sessions={page.data.slice(0, pageSize)} title={level.name} next={next} first={after ? schedule : undefined}/>;
  }
  return props.view === "share-resources" ? <ShareResources {...props} jobTitle={level.name}/> : <JobLeads {...props} level={level}/>;
}
