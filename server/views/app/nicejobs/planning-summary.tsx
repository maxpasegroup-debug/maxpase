import type { ReactNode } from "react";
import { Progress } from "@client/components/ui/primitives";
import theme from "@client/app/app/nicejobs/training-detail.module.css";
import layout from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/participant-planning.module.css";

export function PlanningHeading({ title, context, controls }: { title: string; context: string; controls?: ReactNode }) {
  return <header className={theme.hero + " " + styles.heading}>
    <div><h1 className={layout.heading}>{title}</h1><p>{context}</p></div>{controls}
  </header>;
}

export function TargetSummary({ title, facts, percent, note, children }: {
  title: string; facts: { label: string; value: ReactNode }[]; percent: number | null; note: string; children?: ReactNode;
}) {
  return <section className={layout.card + " " + styles.summary}>
    <h2>{title}</h2>
    <dl className={styles.facts}>{facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
    {percent !== null && <Progress label="Monthly target progress" showValueLabel value={percent} size="sm" className={styles.progress}/>}
    <p>{note}</p>{children}
  </section>;
}
