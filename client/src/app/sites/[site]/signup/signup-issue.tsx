import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { type PortalLoginState } from "@server/view-actions/ssr-function";
import type { JobsAuthPaths } from "../../jobs-ui/account-layout";
import styles from "../../jobs-ui/account.module.css";

export function SignupIssue({ state, paths, onEditDetails }: {
  state: PortalLoginState;
  paths: JobsAuthPaths;
  onEditDetails?: () => void;
}) {
  if (!state.error) return null;
  return <div>
    <Feedback tone="danger" className={styles.issueMessage}>{state.error}</Feedback>
    {state.contactConflict && <div className={styles.issueActions}>
      <Link href={paths.login} scroll={false} replace>Sign in</Link>
      <Link href={paths.login.replace(/\/login$/, "/verify-email")}>Continue email verification</Link>
      {onEditDetails && <Button type="button" onClick={onEditDetails}>Edit contact details</Button>}
      <Link href={paths.home + "#contact"}>Contact support</Link>
    </div>}
  </div>;
}
