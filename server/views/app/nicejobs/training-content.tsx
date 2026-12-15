import { AlertTriangle, BookOpenCheck, CheckCircle2, ClipboardList, GraduationCap } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { ReportTable } from "./report-table";
import training from "@client/app/app/nicejobs/admin-programme.module.css";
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
  const link = (id: string, draft: boolean) => niceJobsControlHref(base, "templates", query) + "&versionId=" + encodeURIComponent(id)
    + (draft ? "&section=setup&editor=training-setup#training-setup" : "&section=setup#saved-settings");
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
      <p className={training.summaryNote}>{page.rows.length} opportunity version{page.rows.length === 1 ? "" : "s"} on this page. {complete} complete schedule{complete === 1 ? "" : "s"}. {incomplete} draft{incomplete === 1 ? "" : "s"} still need training content.</p>
      <dl className={training.totals}>
        <div><dt><GraduationCap size={16} aria-hidden="true"/>Orientation modules</dt><dd>{totals.modules}</dd></div>
        <div><dt><BookOpenCheck size={16} aria-hidden="true"/>Orientation lessons</dt><dd>{totals.lessons}</dd></div>
        <div><dt><ClipboardList size={16} aria-hidden="true"/>Practice stages</dt><dd>{totals.stages}</dd></div>
        <div><dt><CheckCircle2 size={16} aria-hidden="true"/>Training activities</dt><dd>{totals.activities}</dd></div>
      </dl>
    </section>
    <section className={styles.panel} aria-labelledby="training-versions-heading">
      <h2 id="training-versions-heading">Training by opportunity version</h2>
      {rows.length ? <ReportTable label="Training by opportunity version"
        columns={["Opportunity and version", "Orientation", "Practice curriculum", "Readiness", "Status", "Manage"]}
        rows={rows.map(row => ({ key: row.id, cells: [
          <>{row.title}<br/><small>{row.code} · v{row.number}</small></>,
          row.modules ? <>{row.modules} module{row.modules === 1 ? "" : "s"}<br/><small>{row.lessons} lesson{row.lessons === 1 ? "" : "s"}</small></> : <small>Not configured</small>,
          row.curriculum || row.activities ? <>{row.stages} stage{row.stages === 1 ? "" : "s"} · {row.activities} activities<br/><small>{row.curriculum
            ? <>{row.durationDays ? `${row.durationDays} days · ` : ""}{row.curriculumIssues === 0 ? "Complete schedule" : `${row.curriculumIssues} outstanding requirement${row.curriculumIssues === 1 ? "" : "s"}`}</> : "Legacy stage format"}</small></> : <small>Not configured</small>,
          row.readiness ? <><CheckCircle2 size={14} aria-hidden="true"/> Configured</> : <><AlertTriangle size={14} aria-hidden="true"/> Not configured</>,
          row.draft ? (row.curriculum && row.curriculumIssues === 0 ? "Draft · ready for review" : "Draft · incomplete") : row.status,
          <Link href={link(row.id, row.draft)} aria-label={`${row.draft ? "Edit" : "Review"} training for ${row.title}, version ${row.number}`}>{row.draft ? "Edit training" : "Review training"}</Link>
        ] }))}/> : <p>No opportunity versions are available in this scope.</p>}
      {page.next && <p><Link href={nextHref(page.next)}>Next versions</Link></p>}
    </section>
  </section>;
}
