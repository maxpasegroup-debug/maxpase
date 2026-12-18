import { ArrowRight, BookOpen, BriefcaseBusiness, ChevronDown, Layers, ListChecks, Pencil, Route, Users } from "lucide-react";
import { orderedJourneyJobs } from "@client/lib/journey-job-placement";
import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import { randomUUID } from "node:crypto";
import { AdvisorLessonEditor } from "@client/app/app/nicejobs/advisor-training-form";
import styles from "@client/app/app/nicejobs/admin-programme.module.css";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { advisorTraining } from "@server/services/nicejobs/advisor-training";
import { defaultLevelJobs, futureChapters } from "@server/services/nicejobs/future-chapters";

type Query = Record<string, string | string[] | undefined>;
type ProgrammePage = Awaited<ReturnType<typeof niceJobsControlPanel.programmes>>;
type Journey = Awaited<ReturnType<typeof futureChapters.read>>;

function journeyLevels(journey: Journey, opportunities: ProgrammePage["opportunityChapters"]) {
  if (journey.jobChoices) {
    const choices = new Map(journey.jobChoices.map(job => [job.key, job]));
    return orderedJourneyJobs(journey.levelJobs ?? defaultLevelJobs, [...choices.keys()]).map((jobKey, index) => {
      const choice = choices.get(jobKey)!;
      const chapter = opportunities.find(job => job.code === choice.template.code);
      return { level: index + 1, jobKey, title: choice.title,
        job: { title: choice.title, role: choice.template.code, versionId: choice.id, templateId: chapter?.templateId } };
    });
  }
  return defaultLevelJobs.map((defaultCode, index) => {
    const fallback = opportunities[index - 1];
    const key = journey.levelJobs ? journey.levelJobs[index] : fallback?.code ?? defaultCode;
    const job = journey.levelJobs ? opportunities.find(item => item.code === key) : fallback;
    const preview = index === 0 ? journey.welcome : journey.chapters[index - 3];
    return { level: index + 1, job, jobKey: job?.code, title: job?.title ?? preview?.title ?? "Upcoming opportunity" };
  });
}

export async function ProgrammeManagement({ userId, base, realm, query, adminViews, canReadVersions, canArrangeJourney }: {
  adminViews?: string[]; userId: string; base: string; realm: string; query: Query; canReadVersions: boolean; canArrangeJourney: boolean;
}) {
  const companyId = typeof query.companyId === "string" ? query.companyId : undefined;
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const page = canReadVersions ? await niceJobsControlPanel.programmes(userId, { companyId, divisionId }, query.after) : null;
  const journey = page?.careerVisible || canArrangeJourney ? await futureChapters.read(userId, true) : null;
  const hasPostings = adminViews?.includes("templates");
  const canSeeJobLevels = adminViews?.includes("training-management") && !hasPostings;
  const jobLevelsOpen = canSeeJobLevels && query.section === "job-levels" && query.arrange !== "1";
  const versionsOpen = !jobLevelsOpen && !!page && (!journey || (query.section === "versions" && query.arrange !== "1"));
  const jobLevels = canSeeJobLevels && !versionsOpen ? await advisorTraining.levelsByJob(userId, divisionId) : [];
  const workspace = niceJobsControlHref(base, "programme-management", query);
  const versionsHref = workspace + "&section=versions";
  const versionLink = (id: string, suffix = "") => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id) + suffix;
  const levels = journey ? journeyLevels(journey, page?.opportunityChapters ?? []) : [];
  const jobs = levels.filter(item => item.job).length;
  const assignLevel = query.arrange === "1" && typeof query.assignLevel === "string" && /^[1-5]$/.test(query.assignLevel) ? Number(query.assignLevel) : undefined;
  const listHref = workspace + (jobLevelsOpen ? "&section=job-levels" : "");
  function lessonHref(key: string, position: number, area?: string) {
    const url = niceJobsControlHref(base, "programme-management", { ...query, divisionId: area ?? divisionId });
    return url + (jobLevelsOpen ? "&section=job-levels" : "") + "&" + new URLSearchParams({ lessonJob: key, lessonLevel: String(position) });
  }
  if (canSeeJobLevels && typeof query.lessonJob === "string") {
    const job = jobLevels.find(item => item.key === query.lessonJob);
    const areas = job?.areas.filter(area => area.canManage) ?? [];
    const jobLesson = query.lessonLevel === undefined;
    const position = jobLesson ? 1 : typeof query.lessonLevel === "string" ? Number(query.lessonLevel) : NaN;
    const validPosition = Number.isSafeInteger(position) && position > 0 && position <= 2147483647;
    return <section className={styles.workspace}>
      <Link href={listHref}>← Journey and missions</Link>
      {job && areas.length > 0 && validPosition ? <>
        <header className={styles.heading}><h1>{jobLesson ? "Add job lesson" : "Add lesson to level " + position}</h1><p>{job.title}</p></header>
        <AdvisorLessonEditor key={job.key + ":" + position + ":" + (divisionId ?? "")} initialId={randomUUID()} base={base}
          initialJobKey={job.key} fixedLevel={position} jobLesson={jobLesson} jobs={[{ key: job.key, title: job.title, materials: job.materials, areas: areas.map(area => area.id) }]}
          areas={areas.map(({ id, name }) => ({ id, name }))} levels={areas.flatMap(area => area.levels)}/>
      </> : <p>This job level is unavailable for lesson editing in the selected business area.</p>}
    </section>;
  }

  return <section className={styles.workspace}>
    <header className={styles.heading}>
      <h1>Journey and missions</h1>
      <p>Arrange the jobs participants unlock and set lesson deadlines.</p>
    </header>
    {((journey && page) || canSeeJobLevels) && <nav aria-label="Journey workspace" className={styles.tabs}>
      {journey && <Link href={workspace} aria-current={!versionsOpen && !jobLevelsOpen ? "page" : undefined}><Route size={17} aria-hidden/>Journey levels</Link>}
      {canSeeJobLevels && <Link href={workspace + "&section=job-levels"} aria-current={jobLevelsOpen ? "page" : undefined}><BriefcaseBusiness size={17} aria-hidden/>Job levels</Link>}
      {page && <Link href={versionsHref} aria-current={versionsOpen ? "page" : undefined}><Layers size={17} aria-hidden/>Opportunity versions</Link>}
    </nav>}

    {jobLevelsOpen && <section className={styles.card} aria-labelledby="job-levels-heading">
      <header className={styles.cardHead}><h2 id="job-levels-heading">Training levels by job</h2></header>
      {jobLevels.length ? jobLevels.map(job => <article key={job.key} className={styles.job}>
        <h3>{job.title}</h3>
        {job.areas.map(area => <section key={area.id} className={styles.jobArea} aria-label={area.name}>
          <header><h4>{area.name}</h4>
            {area.canManage && <Link href={lessonHref(job.key, (area.levels.at(-1)?.position ?? 0) + 1, area.id)}
              aria-label={"Add training level for " + job.title + " in " + area.name}>
              Add level<ArrowRight size={15} aria-hidden/>
            </Link>}
          </header>
          {area.levels.length ? <ol aria-label={job.title + " levels in " + area.name}>
            {area.levels.map(level => <li key={level.position}>
              <span>Level {level.position}</span><strong>{level.title}</strong>
              <small>{level._count.lessons} {level._count.lessons === 1 ? "lesson" : "lessons"}</small>
              {area.canManage && <Link href={lessonHref(job.key, level.position, area.id)}
                aria-label={`Add lesson to level ${level.position} for ${job.title} in ${area.name}`}>Add lesson</Link>}
            </li>)}
          </ol> : <p>No training levels yet.</p>}
        </section>)}
      </article>) : <p className={styles.empty}>No jobs are available for training in this business area.</p>}
    </section>}

    {!versionsOpen && !jobLevelsOpen && journey && <section className={styles.card} aria-labelledby="journey-heading">
      <header className={styles.cardHead}>
        <h2 id="journey-heading">Participant journey</h2>
        <p>{levels.length} levels · {jobs} assigned {jobs === 1 ? "job" : "jobs"}</p>
      </header>
      {journey.canPublish && <details id="journey-levels" className={styles.arrange} open={query.arrange === "1"}>
        <summary><Pencil size={15} aria-hidden/><span className={styles.editText}>Edit levels</span><span className={styles.closeText}>Close editor</span></summary>
        <JourneyPublicationForm realm={realm} {...journey} catalog={!!journey.jobChoices} levelJobs={journey.jobChoices ? levels.map(level => level.jobKey ?? null) : journey.levelJobs} assignLevel={journey.jobChoices ? undefined : assignLevel} workspace={workspace}/>
      </details>}
      {!levels.length && <p>Publish a job to add the first level.</p>}
      <ol className={styles.levels} aria-label="Participant journey levels">
        {levels.map(({ level, title, job, jobKey }) => <li key={level} className={!job && level > 1 ? styles.upcoming : undefined}>
          <span className={styles.marker} aria-hidden="true">{level}</span>
          <div className={styles.levelCopy}>
            <h3><span className={styles.srOnly}>Level {level}. </span>{title}</h3>
            <small>{job ? "Job · " + job.role : level === 1 ? "Welcome and setup" : "Coming soon"}</small>
          </div>
          <div className={styles.links}>
            {jobKey && jobLevels.some(item => item.key === jobKey && item.areas.some(area => area.canManage)) &&
              <Link href={journey.jobChoices ? workspace + "&" + new URLSearchParams({ lessonJob:jobKey }) : lessonHref(jobKey, level)} aria-label={`Add lesson to level ${level} for ${title}`}>
                <BookOpen size={15} aria-hidden/>Add lesson</Link>}
            {!job && journey.canPublish && canSeeJobLevels && <Link href={workspace + "&arrange=1&assignLevel=" + level + "#assign-level-" + level}>
              Assign job to add lessons<ArrowRight size={15} aria-hidden/></Link>}
            {job?.templateId && adminViews?.includes("active-workforce") &&
              <Link href={niceJobsControlHref(base, "active-workforce", query) + "&status=ACTIVE&jobId=" + encodeURIComponent(job.templateId)}
                aria-label={"Participants for " + title}><Users size={15} aria-hidden/>Participants</Link>}
            {job?.versionId && jobKey && hasPostings ?
              <Link href={versionLink(job.versionId, "&" + new URLSearchParams({ jobKey }))} aria-label={"Manage job " + title}>
                Manage job<ArrowRight size={15} aria-hidden/></Link> :
              job && (job.versionId ? <Link href={versionLink(job.versionId, "&section=setup")} aria-label={"View setup for " + title}>
              View setup<ArrowRight size={15} aria-hidden/>
            </Link> : <small>Awaiting publication in this scope</small>)}
          </div>
        </li>)}
      </ol>
    </section>}

    {versionsOpen && page && <JobVersionList page={page} versionsHref={versionsHref} versionLink={versionLink}/>}
  </section>;
}

export function JobVersionList({ page, versionsHref, versionLink }: {
  page: ProgrammePage; versionsHref: string; versionLink: (id: string, suffix?: string) => string;
}) {
  return <section className={styles.card} aria-labelledby="versions-heading">
      <header className={styles.cardHead}>
        <h2 id="versions-heading">Opportunity versions</h2>
        <p>Open a version to review its requirements and training.</p>
      </header>
      {page.rows.length ? <ul className={styles.versions}>{page.rows.map(row => <li key={row.id}>
        <details>
          <summary>
            <span className={styles.versionIcon}><BriefcaseBusiness size={18} aria-hidden/></span>
            <span className={styles.versionName}><strong>{row.title}</strong><small>{row.code} · Version {row.number}</small></span>
            <span className={styles.status} data-status={row.status}>{row.status.toLowerCase().replaceAll("_", " ")}</span>
            <ChevronDown size={17} aria-hidden className={styles.chevron}/>
          </summary>
          <div className={styles.versionBody}>
            <div className={styles.requirement}><h3>Entry requirements</h3>
              {row.journey?.title && <strong>{row.journey.title}</strong>}
              <p>{row.journey?.prerequisite ? [
                row.journey.prerequisite.sourceCode,
                row.journey.prerequisite.requireReadiness && "Practical jobs or approved readiness",
                row.journey.prerequisite.verifiedAdmissions + " qualifying admissions",
              ].filter(Boolean).join(" · ") : "Published job requirements"}</p>
            </div>
            <div className={styles.training}><span><BookOpen size={15} aria-hidden/>{row.lessons} orientation {row.lessons === 1 ? "lesson" : "lessons"}</span>
              <span><ListChecks size={15} aria-hidden/>{row.activities} training {row.activities === 1 ? "activity" : "activities"}</span></div>
            <div className={styles.links}><Link href={versionLink(row.id, row.draft ? "&section=setup&editor=opportunity-setup#opportunity-setup" : "")}>
              {row.draft ? "Edit opportunity" : "View version"}<ArrowRight size={15} aria-hidden/></Link>
              {row.draft && <Link href={versionLink(row.id, "&section=setup&editor=training-setup#training-setup")}>Training and missions<ArrowRight size={15} aria-hidden/></Link>}
            </div>
          </div>
        </details>
      </li>)}</ul> : <p className={styles.empty}>No opportunity versions are available in this scope.</p>}
      {page.next && <div className={styles.more}><Link href={versionsHref + "&after=" + encodeURIComponent(page.next)}>Next versions<ArrowRight size={15} aria-hidden/></Link></div>}
    </section>;
}
