import styles from "../../jobs-ui/account.module.css";

const stages = ["Your details", "Email", "PIN", "Terms"] as const;

export function SignupProgress({ current }: { current: typeof stages[number] }) {
  return <ol className={styles.steps} aria-label="Account setup progress">
    {stages.map(stage => <li key={stage} aria-current={stage === current ? "step" : undefined}>{stage}</li>)}
  </ol>;
}
