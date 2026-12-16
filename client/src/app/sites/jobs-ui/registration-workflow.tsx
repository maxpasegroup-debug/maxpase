"use client";
import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { createContext, useContext, type ReactNode } from "react";
import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { HeaderThemeSwitch } from "@client/components/ui/appearance";
import type { JobsAuthPaths } from "./auth-shell";
import styles from "./registration-workflow.module.css";

export const registrationSteps = [
  "Play introduction", "Register and Complete Application", "Review Participation Terms and Incentive Policy",
  "Explicitly Accept Terms", "Registration status", "Receive Confirmation Email", "Open your dashboard"
] as const;
const WorkflowContext = createContext(false);
export const useRegistrationWorkflow = () => useContext(WorkflowContext);

export function RegistrationWorkflow({ current, paths, children, completedContent, signedIn = false, completedSteps = [], dashboardHref }: {
  current: number; paths: JobsAuthPaths; children: ReactNode; completedContent?: Partial<Record<number, ReactNode>>; signedIn?: boolean; completedSteps?: number[]; dashboardHref?: string;
}) {
  return <WorkflowContext.Provider value={true}><main className={styles.page}>
    <header className={styles.header}><div>
      <Anchor className={styles.brand} aria-label="NICEJOBS home" href={paths.home}><NiceJobsLogo /></Anchor>
      <div className={styles.tools}><HeaderThemeSwitch label="Dark mode"/><Anchor className={styles.nav} href={signedIn ? paths.home : paths.login}>{signedIn ? "Home" : "Sign in"}</Anchor></div>
    </div></header>
    <div className={styles.content}>
      <div className={styles.heading}><h1>Registration &amp; onboarding</h1>
        <div className={styles.progress}><span>Step {String(current).padStart(2, "0")} of 07</span>
          <progress aria-label="Registration step" value={current} max={registrationSteps.length}/></div>
      </div>
      <ol aria-label="Registration workflow" className={styles.steps}>
        {registrationSteps.map((title, index) => {
          const step = index + 1, active = step === current, done = !active && (step < current || completedSteps.includes(step));
          const href = step === 7 ? dashboardHref : undefined;
          const Card = href ? Anchor : "div";
          return <li key={title} className={styles.step} data-state={active ? "current" : done ? "completed" : href ? "available" : "upcoming"} aria-current={active ? "step" : undefined}>
            <Card href={href} aria-label={href ? title : undefined} className={href ? `${styles.card} ${styles.dashboardCard}` : styles.card}>
              <div className={styles.row}><span className={styles.number}>{String(step).padStart(2, "0")}</span><h2>{title}</h2>
                {done && <span className={styles.check} role="img" aria-label="Completed"><Check size={16} strokeWidth={2.5}/></span>}
                {active && <span className={styles.current}>Current step</span>}
                {href && <ArrowRight size={18} aria-hidden="true"/>}
              </div>
              {active && <div className={styles.body}>{children}</div>}
              {done && completedContent?.[step] && <div className={styles.history}>{completedContent[step]}</div>}
            </Card>
            {step < registrationSteps.length && <div className={styles.connector} aria-hidden="true"><ArrowDown size={18}/></div>}
          </li>;
        })}
      </ol>
    </div>
  </main></WorkflowContext.Provider>;
}
