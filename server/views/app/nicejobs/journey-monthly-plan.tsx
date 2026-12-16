import { ArrowRight, Target } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import styles from "@client/app/app/nicejobs/journey-sidebar.module.css";
import { opportunityHref } from "./opportunity-browse";

export function JourneyMonthlyPlan({ base, target, earnings, admissions }: {
  base: string; target?: string; earnings?: string; admissions?: number;
}) {
  return <section className={styles.card} aria-label="Monthly plan">
    <h2><Target size={18} aria-hidden="true"/>Monthly plan</h2>
    <dl className={styles.target}>
      <dt>Earning target</dt>
      <dd>{target ?? <Link href={opportunityHref(base, "worker-profile", { section: "target" })}>Set a target</Link>}</dd>
    </dl>
    {earnings === undefined && admissions === undefined
      ? <p className={styles.note}>Verified earnings and admissions are unavailable for this month.</p>
      : <dl className={styles.figures}>
        <div><dt>Verified earnings</dt><dd>{earnings ?? "Unavailable"}</dd></div>
        <div><dt>Verified admissions</dt><dd>{admissions ?? "Unavailable"}</dd></div>
      </dl>}
    <Link className={styles.footer} href={opportunityHref(base, "earnings-overview")}>View earnings <ArrowRight size={15} aria-hidden="true"/></Link>
  </section>;
}
