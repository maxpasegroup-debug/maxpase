import { ArrowRight, BookOpen, BriefcaseBusiness, ChevronDown, Layers, ListChecks, Pencil, Route, Users } from "lucide-react";
import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import styles from "@client/app/app/nicejobs/admin-programme.module.css";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { defaultLevelJobs, futureChapters } from "@server/services/nicejobs/future-chapters";

type Query = Record<string, string | string[] | undefined>;
type ProgrammePage = Awaited<ReturnType<typeof niceJobsControlPanel.programmes>>;
type Journey = Awaited<ReturnType<typeof futureChapters.read>>;

function journeyLevels(journey: Journey, opportunities: ProgrammePage["opportunityChapters"]) {
  return defaultLevelJobs.map((defaultCode, index) => {
    const fallback = opportunities[index - 1];
    const key = journey.levelJobs ? journey.levelJobs[index] : fallback?.code ?? defaultCode;
    const choice = journey.jobChoices?.find(job => job.key === key)
      ?? journey.jobChoices?.find(job => job.template.code === key);
    const chapter = journey.levelJobs || choice
      ? opportunities.find(job => job.code === (choice?.template.code ?? key))
      : fallback;
    const job = choice ? { title: choice.title, role: choice.template.code, versionId: choice.id, templateId: chapter?.templateId } : chapter;
    const preview = index === 0 ? journey.welcome : journey.chapters[index - 3];
    return { level: index + 1, job, title: job?.title ?? preview?.title ?? "Upcoming opportunity" };
  });
}

export async function ProgrammeManagement({ userId, base, realm, query, adminViews, canReadVersions, canArrangeJourney }: {
  adminViews?: string[]; userId: string; base: string; realm: string; query: Query; canReadVersions: boolean; canArrangeJourney: boolean;
}) {
  const companyId = typeof query.companyId === "string" ? query.companyId : undefined;
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const page = canReadVersions ? await niceJobsControlPanel.programmes(userId, { companyId, divisionId }, query.after) : null;
  const journey = page?.careerVisible || canArrangeJourney ? await futureChapters.read(userId, true) : null;
  const versionsOpen = !!page && (!journey || (query.section === "versions" && query.arrange !== "1"));
  const workspace = niceJobsControlHref(base, "programme-management", query);
  const versionsHref = workspace + "&section=versions";
  const versionLink = (id: string, suffix = "") => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id) + suffix;
  const levels = journey ? journeyLevels(journey, page?.opportunityChapters ?? []) : [];
  const jobs = levels.filter(item => item.job).length;

  return <section className={styles.workspace}>
    <header className={styles.heading}>
      <h1>Journey and missions</h1>
      <p>Manage the path participants follow and the training for each opportunity.</p>
    </header>
    {journey && page && <nav aria-label="Journey workspace" className={styles.tabs}>
      <Link href={workspace} aria-current={!versionsOpen ? "page" : undefined}><Route size={17} aria-hidden/>Journey levels</Link>
      <Link href={versionsHref} aria-current={versionsOpen ? "page" : undefined}><Layers size={17} aria-hidden/>Opportunity versions</Link>
    </nav>}

    {!versionsOpen && journey && <section className={styles.card} aria-labelledby="journey-heading">
      <header className={styles.cardHead}>
        <h2 id="journey-heading">Participant journey</h2>
        <p>{levels.length} levels · {jobs} assigned {jobs === 1 ? "job" : "jobs"}</p>
      </header>
      {journey.canPublish && <details id="journey-levels" className={styles.arrange} open={query.arrange === "1"}>
        <summary><Pencil size={15} aria-hidden/><span className={styles.editText}>Edit levels</span><span className={styles.closeText}>Close editor</span></summary>
        <JourneyPublicationForm realm={realm} {...journey}/>
      </details>}
      <ol className={styles.levels} aria-label="Participant journey levels">
        {levels.map(({ level, title, job }) => <li key={level} className={!job && level > 1 ? styles.upcoming : undefined}>
          <span className={styles.marker} aria-hidden="true">{level}</span>
          <div className={styles.levelCopy}>
            <h3><span className={styles.srOnly}>Level {level}. </span>{title}</h3>
            <small>{job ? "Job · " + job.role : level === 1 ? "Welcome and setup" : "Coming soon"}</small>
          </div>
          {job && <div className={styles.links}>
            {job.templateId && adminViews?.includes("active-workforce") &&
              <Link href={niceJobsControlHref(base, "active-workforce", query) + "&status=ACTIVE&jobId=" + encodeURIComponent(job.templateId)}
                aria-label={"Participants for " + title}><Users size={15} aria-hidden/>Participants</Link>}
            {job.versionId ? <Link href={versionLink(job.versionId, "&section=setup")} aria-label={"View setup for " + title}>
              View setup<ArrowRight size={15} aria-hidden/>
            </Link> : <small>Awaiting publication in this scope</small>}
          </div>}
        </li>)}
      </ol>
    </section>}

    {versionsOpen && page && <section className={styles.card} aria-labelledby="versions-heading">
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
              ].filter(Boolean).join(" · ") : "Published application rules"}</p>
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
    </section>}
  </section>;
}
