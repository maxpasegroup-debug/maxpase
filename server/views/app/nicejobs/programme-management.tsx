import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { futureChapters } from "@server/services/nicejobs/future-chapters";
import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import styles from "./analytics.module.css";

type Query = Record<string, string | string[] | undefined>;
export async function ProgrammeManagement({ userId, base, realm, query, adminViews }: { adminViews?: string[]; userId: string; base: string; realm: string; query: Query }) {
  const companyId = typeof query.companyId === "string" ? query.companyId : undefined;
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const page = await niceJobsControlPanel.programmes(userId, {companyId, divisionId}, query.after);
  const chapters = page.careerVisible ? await futureChapters.read(userId) : null;
  const link = (id: string, anchor: string) => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id) + anchor;
  return <section className={styles.page}><header className={styles.heading}><div><h1>Journey and mission management</h1>
    <p>Manage each level’s small jobs, training and entry requirements.</p></div></header>
    {chapters && <section className={styles.panel}><h2>Participant chapters</h2>
      <ol className={styles.chapterList}>
        <li><span>Level 1</span><strong>{chapters.welcome.title}</strong></li>
        {page.opportunityChapters.map((chapter, index) => <li key={chapter.code}>
          <span>Level {index + 2}</span><div><strong>{chapter.title}</strong><small>{chapter.role}</small></div>
          <div className={styles.chapterActions}>{chapter.templateId && adminViews?.includes("active-workforce") && <Link href={niceJobsControlHref(base, "active-workforce", query)
            + "&status=ACTIVE&jobId=" + encodeURIComponent(chapter.templateId)} aria-label={"Choose a participant for " + chapter.title}>Level participants</Link>}
          {chapter.versionId ? <Link href={link(chapter.versionId, "&section=setup")} aria-label={"View version for " + chapter.title}>View version</Link> : <small>Awaiting publication in this scope</small>}</div>
        </li>)}
        {chapters.chapters.map((chapter, index) => <li key={index}><span>Level {index + 4}</span><strong>{chapter.title}</strong><small>Coming soon</small></li>)}
      </ol>
      {chapters.canPublish && <div className={styles.chapterEditor}><NativeDisclosure title="Edit welcome and upcoming chapters">
        <JourneyPublicationForm realm={realm} {...chapters} opportunityChapters={page.opportunityChapters.map(chapter => ({
          title: chapter.title, href: chapter.versionId ? link(chapter.versionId, "&section=setup") : undefined,
        }))}/>
      </NativeDisclosure></div>}</section>}
    <section className={styles.panel}><h2>Opportunity versions</h2>
      {page.rows.length ? <div className={styles.scroll} role="region" aria-label="Opportunity versions" tabIndex={0}><table><thead><tr><th>Opportunity and version</th><th>Journey requirement</th><th>Orientation lessons</th><th>Training activities</th><th>Manage</th></tr></thead>
        <tbody>{page.rows.map(row => <tr key={row.id}><th scope="row">{row.title}<br/>{row.code} · v{row.number} · {row.status}</th>
          <td>{row.journey?.title && <strong>{row.journey.title}<br/></strong>}{row.journey?.prerequisite ?
          [row.journey.prerequisite.sourceCode, row.journey.prerequisite.requireReadiness && "Practical jobs or approved readiness", row.journey.prerequisite.verifiedAdmissions + " qualifying admissions"].filter(Boolean).join(" · ") : "Published application rules"}</td>
          <td>{row.lessons}</td><td>{row.activities}</td><td><Link href={link(row.id, row.draft ? "#opportunity-setup" : "")}>View version</Link>
            {row.draft && <><br/><Link href={link(row.id, "#training-setup")}>Training and missions</Link></>}</td></tr>)}</tbody></table></div> : <p>No opportunity versions are available in this scope.</p>}
      {page.next && <p><Link href={niceJobsControlHref(base, "programme-management", query) + "&after=" + encodeURIComponent(page.next)}>Next versions</Link></p>}
    </section></section>;
}
