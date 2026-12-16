import type { ReactNode } from "react";
import { ArrowRight, Flag } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Progress } from "@client/components/ui/primitives";
import styles from "@client/app/app/nicejobs/level-details.module.css";

export type LevelStep = { href: string; label: string; description: string };

export function LevelSummary({ number, title, status, role, description, progress, step, children }: {
  number: number; title: string; status: string; role?: string; description?: string; progress?: number; step?: LevelStep; children?: ReactNode;
}) {
  return <header className={styles.hero}>
    <div className={styles.intro}>
      <div className={styles.meta}><Flag size={16} aria-hidden="true"/>Level {number}
        <span data-status={status}>{status}</span></div>
      <h1>{title}</h1>
      {role && role !== title && <p>{role}</p>}
      {description && (step ? <details className={styles.about}><summary>About this level</summary><p>{description}</p></details> : <p>{description}</p>)}
      {progress !== undefined && <Progress size="sm" label="Required level progress" showValueLabel value={progress}/>}
      {children && <div className={styles.secondary}>{children}</div>}
    </div>
    {step && <section className={styles.next} aria-label="Your next step">
      <h2>Your next step</h2><p>{step.description}</p>
      <Link className={styles.action} href={step.href}>{step.label}<ArrowRight size={16} aria-hidden="true"/></Link>
    </section>}
  </header>;
}
