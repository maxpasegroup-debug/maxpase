import { SixDigitField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import styles from "./account.module.css";

export function JobsCodeFields({ challengeId }: { challengeId: string }) {
  return <>
    <HiddenField name="step" value="VERIFY" />
    <HiddenField name="challengeId" value={challengeId} />
    <div className={styles.field}>
      <label htmlFor="jobs-code">Six-digit email code</label>
      <SixDigitField id="jobs-code" name="code" autoComplete="one-time-code" isRequired
        description="The code expires in 10 minutes and can be used once." />
    </div>
  </>;
}
