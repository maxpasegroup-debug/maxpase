"use client";
import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { createContext, useContext, type ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { HeaderThemeSwitch } from "@client/components/ui/appearance";
import type { JobsAuthPaths } from "./auth-shell";
import styles from "./registration-workflow.module.css";

export const registrationSteps = [
  "Welcome introduction", "Account and application", "Review the policies",
  "Confirm acceptance", "Registration status", "Confirmation email", "Open your dashboard"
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
      <div className={styles.heading}>
        <h1>Registration &amp; onboarding</h1>
        <div className={styles.progress}><span>Step {current} of {registrationSteps.length}</span>
          <progress aria-label="Registration step" value={current} max={registrationSteps.length}/></div>
      </div>
      <div className={styles.layout}>
        <section className={styles.card} aria-labelledby="registration-current">
          <h2 id="registration-current">{registrationSteps[current - 1]}</h2>
          <div className={styles.body}>{children}</div>
          {dashboardHref && <Anchor className={styles.dashboardAction} href={dashboardHref} aria-label="Open your dashboard">
            Open your dashboard <ArrowRight size={17} aria-hidden="true"/>
          </Anchor>}
        </section>
        <aside className={styles.checklist} aria-labelledby="registration-checklist">
          <h2 id="registration-checklist">Registration checklist</h2>
          <ol aria-label="Registration workflow" className={styles.steps}>
            {registrationSteps.map((title, index) => {
              const step = index + 1, active = step === current, done = !active && (step < current || completedSteps.includes(step));
              return <li key={title} data-state={active ? "current" : done ? "completed" : "upcoming"} aria-current={active ? "step" : undefined}>
                <span className={styles.number}>{done ? <Check size={15} role="img" aria-label="Completed"/> : step}</span>
                <div><span>{title}</span>
                  {done && completedContent?.[step] && <div className={styles.history}>{completedContent[step]}</div>}
                </div>
              </li>;
            })}
          </ol>
        </aside>
      </div>
    </div>
  </main></WorkflowContext.Provider>;
}
