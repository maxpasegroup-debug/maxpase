import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { futureChapters } from "@server/services/nicejobs/future-chapters";
import { JourneyPublicationForm } from "@client/app/app/nicejobs/journey-publication-form";
import styles from "./analytics.module.css";

type Query = Record<string, string | string[] | undefined>;
export async function ProgrammeManagement({ userId, base, realm, query }: { userId: string; base: string; realm: string; query: Query }) {
  const companyId = typeof query.companyId === "string" ? query.companyId : undefined;
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const page = await niceJobsControlPanel.programmes(userId, {companyId, divisionId}, query.after);
  const chapters = page.careerVisible ? await futureChapters.read(userId) : null;
  const link = (id: string, anchor: string) => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id) + anchor;
  return <section className={styles.page}><header className={styles.heading}><div><h1>Journey and mission management</h1>
    <p>Review participant chapters, entry requirements and training by opportunity version.</p></div></header>
    {chapters && <section className={styles.panel}><h2>Participant chapters</h2><p>1 · {chapters.welcome.title}</p>
      <p>4 · {chapters.chapters[0].title} · Coming soon</p><p>5 · {chapters.chapters[1].title} · Coming soon</p>
      {chapters.canPublish && <details><summary>Edit welcome and upcoming chapters</summary><JourneyPublicationForm realm={realm} {...chapters}/></details>}</section>}
    <section className={styles.panel}><h2>Opportunity versions</h2>
      {page.rows.length ? <div className={styles.scroll} role="region" aria-label="Opportunity versions" tabIndex={0}><table><thead><tr><th>Opportunity and version</th><th>Journey requirement</th><th>Orientation lessons</th><th>Training activities</th><th>Manage</th></tr></thead>
        <tbody>{page.rows.map(row => <tr key={row.id}><th scope="row">{row.title}<br/>{row.code} · v{row.number} · {row.status}</th>
          <td>{row.journey?.title && <strong>{row.journey.title}<br/></strong>}{row.journey?.prerequisite ?
          [row.journey.prerequisite.sourceCode, row.journey.prerequisite.requireReadiness && "Approved readiness", row.journey.prerequisite.verifiedAdmissions + " qualifying admissions"].filter(Boolean).join(" · ") : "Published application rules"}</td>
          <td>{row.lessons}</td><td>{row.activities}</td><td><Link href={link(row.id, row.draft ? "#opportunity-setup" : "")}>View version</Link>
            {row.draft && <><br/><Link href={link(row.id, "#training-setup")}>Training and missions</Link></>}</td></tr>)}</tbody></table></div> : <p>No opportunity versions are available in this scope.</p>}
      {page.next && <p><Link href={niceJobsControlHref(base, "programme-management", query) + "&after=" + encodeURIComponent(page.next)}>Next versions</Link></p>}
    </section></section>;
}
