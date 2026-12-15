import { ReportTable } from "./report-table";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { defaultLevelJobs, futureChapters } from "@server/services/nicejobs/future-chapters";
import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import programme from "@client/app/app/nicejobs/admin-programme.module.css";
import styles from "./analytics.module.css";

type Query = Record<string, string | string[] | undefined>;
export async function ProgrammeManagement({ userId, base, realm, query, adminViews, canReadVersions, canArrangeJourney }: {
  adminViews?: string[]; userId: string; base: string; realm: string; query: Query; canReadVersions: boolean; canArrangeJourney: boolean;
}) {
  const companyId = typeof query.companyId === "string" ? query.companyId : undefined;
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const page = canReadVersions ? await niceJobsControlPanel.programmes(userId, {companyId, divisionId}, query.after) : null;
  const chapters = page?.careerVisible || canArrangeJourney ? await futureChapters.read(userId, true) : null;
  const link = (id: string, anchor: string) => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id) + anchor;
  return <section className={styles.page}><header className={styles.heading}><div><h1>Journey and missions</h1>
    <p>Manage each level’s small jobs, training and entry requirements.</p></div></header>
    {chapters && <section className={styles.panel} aria-labelledby="journey-levels-heading"><h2 id="journey-levels-heading">Journey levels</h2>
      <ol className={programme.levels}>
        {[1,2,3,4,5].map(level => {
          const code = chapters.levelJobs ? chapters.levelJobs[level-1] : page?.opportunityChapters[level-2]?.code ?? defaultLevelJobs[level-1];
          const choice = chapters.jobChoices?.find(item => item.key === code || item.template.code === code);
          const job = choice ? {title: choice.title, role: choice.template.code, versionId: choice.id, templateId: page?.opportunityChapters.find(item => item.code === choice.template.code)?.templateId}
            : chapters.levelJobs ? page?.opportunityChapters.find(item => item.code === code) : page?.opportunityChapters[level-2];
          const title = level === 1 ? chapters.welcome.title : chapters.chapters[level-4]?.title ?? "Upcoming opportunity";
          return <li key={level}><span>Level {level}</span>{job ? <><div><strong>{job.title}</strong><small>{job.role}</small></div>
            <div className={programme.levelLinks}>{job.templateId && adminViews?.includes("active-workforce") && <Link href={niceJobsControlHref(base, "active-workforce", query)
              + "&status=ACTIVE&jobId=" + encodeURIComponent(job.templateId)} aria-label={"Choose a participant for " + job.title}>Level participants</Link>}
              {job.versionId ? <Link href={link(job.versionId, "&section=setup")} aria-label={"View version for " + job.title}>View version</Link> : <small>Awaiting publication in this scope</small>}</div></>
            : <div><strong>{title}</strong>{level > 1 && <small>Coming soon</small>}</div>}</li>;
        })}
      </ol>
      {chapters.canPublish && <div className={programme.arrange}><NativeDisclosure title="Arrange journey levels" id="journey-levels" defaultOpen={query.arrange === "1"}>
        <JourneyPublicationForm realm={realm} {...chapters}/>
      </NativeDisclosure></div>}</section>}
    {page && <section className={styles.panel}><h2>Opportunity versions</h2>
      {page.rows.length ? <ReportTable label="Opportunity versions"
        columns={["Opportunity and version", "Journey requirement", "Orientation lessons", "Training activities", "Manage"]}
        rows={page.rows.map(row => ({ key: row.id, cells: [
          <>{row.title}<br/>{row.code} · v{row.number} · {row.status}</>,
          <>{row.journey?.title && <strong>{row.journey.title}<br/></strong>}{row.journey?.prerequisite
            ? [row.journey.prerequisite.sourceCode, row.journey.prerequisite.requireReadiness && "Practical jobs or approved readiness", row.journey.prerequisite.verifiedAdmissions + " qualifying admissions"].filter(Boolean).join(" · ")
            : "Published application rules"}</>,
          row.lessons, row.activities,
          <><Link href={link(row.id, row.draft ? "&section=setup&editor=opportunity-setup#opportunity-setup" : "")}>View version</Link>
            {row.draft && <><br/><Link href={link(row.id, "&section=setup&editor=training-setup#training-setup")}>Training and missions</Link></>}</>,
        ] }))}/> : <p>No opportunity versions are available in this scope.</p>}
      {page.next && <p><Link href={niceJobsControlHref(base, "programme-management", query) + "&after=" + encodeURIComponent(page.next)}>Next versions</Link></p>}
    </section>}</section>;
}
