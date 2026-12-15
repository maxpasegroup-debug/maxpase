import { ChevronDown } from "lucide-react";
import { DirectorWorkQueue } from "@client/app/app/nicejobs/director-work-queue";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { adminCommandQueues } from "@client/lib/admin-command-queues";
import { niceJobsControlHref, niceJobsControlRecordHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";
import { registrationDirectory } from "@server/services/nicejobs/registration-directory";
import { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import styles from "./admin-operations.module.css";

export async function AdminWorkQueue({ userId, base, query, views }: {
  userId: string; base: string; query: Record<string, string | string[] | undefined>; views: string[];
}) {
  const divisionId = typeof query.divisionId === "string" ? query.divisionId : undefined;
  const [{ data, financeAttention }, registrationReviews] = await Promise.all([
    workforceCommandCenter.workQueue(userId, { divisionId }),
    views.includes("registration-review") ? registrationDirectory.reviewCounts(userId, divisionId) : null,
  ]);
  const hasView = (view: string) => views.includes(view);
  const queues = adminCommandQueues({ data, base, query, hasView, registrationReviews, finance: {
    counts: financeAttention, href: kind => hasView("finance-" + kind)
      ? niceJobsControlHref(base, "finance-" + kind, query) + "&financeAttention=" + (kind === "exceptions" ? "failed" : "pending") : null,
  } });
  return <section className={styles.page}>
    <header><h1>Work queue</h1><p>{data.company} · Updated <time dateTime={data.asOf.toISOString()}>
      {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(data.asOf)} UTC</time></p></header>
    <Form method="get" action={base} className={styles.filters}>
      <HiddenField name="view" value="workforce-command"/><HiddenField name="companyId" value={data.companyId}/>
      <ChoiceField name="divisionId" defaultValue={divisionId ?? ""} label="Division"
        options={[{ value: "", label: "All authorized divisions" }, ...data.divisions.map(row => ({ value: row.id, label: row.name }))]}/>
      <Button type="submit" color="primary">Apply division</Button>
    </Form>
    <DirectorWorkQueue queues={queues} fullHref={null} expanded/>
    <details className={styles.disclosure}><summary>Workload by area <ChevronDown size={16} aria-hidden="true"/></summary>
      <dl className={styles.totals}>{data.metrics.filter(item => item.state !== "NOT_AUTHORIZED").map(item => {
        const source = item.href && new URL(item.href, "http://nicejobs.local");
        const targetView = source && source.searchParams.get("view");
        const href = item.state === "AVAILABLE" && item.href && targetView && hasView(niceJobsSidebarView(targetView))
          ? niceJobsControlRecordHref(base, item.href, data.companyId) : null;
        return <div key={item.key}><dt>{href ? <Link href={href}>{item.label}</Link> : item.label}</dt>
          <dd>{item.state === "AVAILABLE" ? item.value : "Not configured"}</dd></div>;
      })}</dl>
    </details>
    <details className={styles.disclosure}><summary>Processing status <ChevronDown size={16} aria-hidden="true"/></summary>
      <dl className={styles.totals}>
        <div><dt>Automatic scheduler</dt><dd>{data.scheduler === "NOT_CONFIGURED" ? "Not configured" : data.scheduler}</dd></div>
        <div><dt>Payment provider</dt><dd>{data.payoutProvider === "NOT_CONFIGURED" ? "Not configured" : data.payoutProvider}</dd></div>
      </dl>
    </details>
  </section>;
}
