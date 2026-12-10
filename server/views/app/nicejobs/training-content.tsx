import { AlertTriangle, BookOpenCheck, CheckCircle2, ClipboardList, GraduationCap } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import styles from "./analytics.module.css";

type Query = Record<string, string | string[] | undefined>;
type Props = { userId: string; base: string; query: Query };

export async function TrainingContentPanel({ userId, base, query }: Props) {
  const companyId = typeof query.companyId === "string" ? query.companyId : undefined;
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const page = await niceJobsControlPanel.programmes(userId, { companyId, divisionId }, query.after);
  const rows = page.rows;
  const totals = rows.reduce((value, row) => ({
    lessons: value.lessons + row.lessons, activities: value.activities + row.activities,
    modules: value.modules + row.modules, stages: value.stages + row.stages,
  }), { lessons: 0, activities: 0, modules: 0, stages: 0 });
  const complete = rows.filter(row => row.curriculum && row.curriculumIssues === 0).length;
  const incomplete = rows.filter(row => row.draft && (!row.curriculum || (row.curriculumIssues ?? 0) > 0)).length;
  const link = (id: string) => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id) + "#training-setup";
  const nextHref = (cursor: string) => {
    const params = new URLSearchParams({ view: "training-management", trainingTab: "content" });
    for (const key of ["companyId", "divisionId"])
      if (typeof query[key] === "string" && query[key]) params.set(key, query[key] as string);
    params.set("after", cursor);
    return base + "?" + params;
  };
  return <section className={styles.page} aria-label="Programme training content">
    <p className={styles.context}>Orientation modules, 30-day practice, readiness and publication status for every opportunity version in this scope.</p>
    <section className={styles.panel} aria-labelledby="training-summary-heading">
      <h2 id="training-summary-heading">Training summary</h2>
      <div className={styles.context}>{page.rows.length} opportunity version{page.rows.length === 1 ? "" : "s"} on this page. {complete} complete schedule{complete === 1 ? "" : "s"}. {incomplete} draft{incomplete === 1 ? "" : "s"} still need training content.</div>
      <div className={styles.actions}>
        <span><GraduationCap size={15}/> {totals.modules} orientation modules</span>
        <span><BookOpenCheck size={15}/> {totals.lessons} orientation lessons</span>
        <span><ClipboardList size={15}/> {totals.stages} practice stages</span>
        <span><CheckCircle2 size={15}/> {totals.activities} training activities</span>
      </div>
    </section>
    <section className={styles.panel} aria-labelledby="training-versions-heading">
      <h2 id="training-versions-heading">Training by opportunity version</h2>
      {rows.length ? <div className={styles.scroll} role="region" aria-label="Training by opportunity version" tabIndex={0}>
        <table><thead><tr><th>Opportunity and version</th><th>Orientation</th><th>Practice curriculum</th><th>Readiness</th><th>Status</th><th>Manage</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <th scope="row">{row.title}<br/><small>{row.code} · v{row.number} · {row.status}</small></th>
            <td>{row.modules ? <>{row.modules} module{row.modules === 1 ? "" : "s"}<br/><small>{row.lessons} lesson{row.lessons === 1 ? "" : "s"}</small></> : <small>Not configured</small>}</td>
            <td>{row.curriculum ? <>{row.stages} stage{row.stages === 1 ? "" : "s"} · {row.activities} activities<br/><small>{row.durationDays ? `${row.durationDays} days · ` : ""}{row.curriculumIssues === 0 ? "Complete schedule" : `${row.curriculumIssues} outstanding requirement${row.curriculumIssues === 1 ? "" : "s"}`}</small></>
              : row.activities ? <>{row.stages} stage{row.stages === 1 ? "" : "s"} · {row.activities} activities<br/><small>Legacy stage format</small></> : <small>Not configured</small>}</td>
            <td>{row.readiness ? <><CheckCircle2 size={14} aria-hidden="true"/> Configured</> : <><AlertTriangle size={14} aria-hidden="true"/> Not configured</>}</td>
            <td>{row.draft ? (row.curriculum && row.curriculumIssues === 0 ? "Draft · ready for review" : "Draft · incomplete") : row.status}</td>
            <td><Link href={link(row.id)}>{row.draft ? "Edit training" : "Review training"}</Link></td>
          </tr>)}</tbody></table>
      </div> : <p>No opportunity versions are available in this scope.</p>}
      {page.next && <p><Link href={nextHref(page.next)}>Next versions</Link></p>}
    </section>
  </section>;
}
