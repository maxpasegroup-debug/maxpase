"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Form } from "@client/components/ui/form";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";
import { jobsEmailLoginAction, jobsPasswordResetAction, type PortalLoginState } from "@server/view-actions/ssr-function";
import { AccountLayout, type JobsAuthPaths } from "../jobs-ui/account-layout";
import { PasswordField } from "../jobs-ui/password-field";
import styles from "../jobs-ui/account.module.css";

export function JobsCodeFields({ challengeId }: { challengeId: string }) {
  return <><HiddenField name="step" value="VERIFY" /><HiddenField name="challengeId" value={challengeId} /><div className={styles.field}><label htmlFor="jobs-code">Six-digit email code</label><SixDigitField id="jobs-code" name="code" autoComplete="one-time-code" isRequired /><p className={styles.hint}>The code expires in 10 minutes and can be used once.</p></div></>;
}

export function JobsEmailAuthForm({ paths, reset = false, versionId }: { paths: JobsAuthPaths; reset?: boolean; versionId?: string }) {
  const [state, action, pending] = useActionState(reset ? jobsPasswordResetAction : jobsEmailLoginAction, {} as PortalLoginState);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [attempted, setAttempted] = useState(false);
  const mismatch = confirmation.length > 0 && password !== confirmation;
  const selected = versionId ? `?versionId=${encodeURIComponent(versionId)}` : "";
  const resetPath = paths.login.replace(/\/login$/, "/legacy-recovery");
  const activationPath = paths.login.replace(/\/login$/, "/activate-pin");
  const verifying = Boolean(state.challengeId);
  const title = state.complete ? "Password changed." : reset ? verifying ? "Set a new password." : "Reset your password." : verifying ? "Check your email." : "Welcome back.";
  const description = state.complete ? "Your other sessions have been signed out. Sign in again with your new password." : reset ? verifying ? "Enter the code from your email, then choose a new password." : "Enter your account email to request a reset code." : verifying ? "Enter the six-digit code to finish signing in." : "Sign in to continue your Nice Jobs journey.";
  return <AccountLayout paths={paths} mode={reset ? "reset" : verifying ? "verify" : "login"} title={title} description={description}>
    {state.message && <Feedback>{state.message}</Feedback>}
    {!state.complete && <Form action={action} className={styles.form} aria-busy={pending} onSubmit={event => { if (reset && verifying && password !== confirmation) { event.preventDefault(); setAttempted(true); } }}>
      {versionId && <HiddenField name="versionId" value={versionId} />}
      <fieldset disabled={pending}>
        {verifying ? <JobsCodeFields challengeId={state.challengeId!} /> : <div className={styles.field}><label htmlFor="jobs-email">Email address</label><TextField id="jobs-email" name="email" type="email" autoComplete="username" maxLength={254} isRequired /></div>}
        {!reset && !verifying && <PasswordField />}
        {reset && verifying && <><PasswordField label="New password" autoComplete="new-password" minLength={12} hint="Use at least 12 characters." onChange={event => setPassword(event.target.value)} /><PasswordField name="confirmPassword" label="Confirm new password" autoComplete="new-password" minLength={12} invalid={mismatch || attempted && password !== confirmation} onChange={event => setConfirmation(event.target.value)} />{(mismatch || attempted && password !== confirmation) && <Feedback tone="danger">Passwords do not match.</Feedback>}</>}
        <SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Please wait..." endContent={<ArrowRight size={18} />}>{verifying ? reset ? "Change password" : "Verify and sign in" : reset ? "Request reset code" : "Continue to email code"}</SubmitButton>
      </fieldset>
      {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    </Form>}
    {state.complete ? <p className={styles.switch}><Link href={activationPath}>Continue to phone activation <ArrowRight size={16} /></Link></p> : <>
      {verifying && <p className={styles.switch}><Link href={(reset ? resetPath : paths.login) + selected}>Start again or request a new code</Link></p>}
      {reset ? <p className={styles.switch}><Link href={activationPath}>Back to activation</Link></p> : <p className={styles.supportLink}><Link href={resetPath}>Forgot your old password?</Link></p>}
    </>}
  </AccountLayout>;
}
