"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { useViewMotion } from "@client/components/ui/view-motion";
import { useActionState } from "react";
import { ArrowRight } from "lucide-react";
import { jobsResendVerificationAction, jobsVerifyEmailAction, type PortalLoginState } from "@server/view-actions/ssr-function";
import { AccountLayout, type JobsAuthPaths } from "../jobs-ui/account-layout";
import { PhoneField } from "../jobs-ui/phone-field";
import { PinField } from "../jobs-ui/pin-field";
import styles from "../jobs-ui/account.module.css";

export function JobsResendVerificationForm({ paths }: { paths: JobsAuthPaths }) {
  const [state, action, pending] = useActionState(jobsResendVerificationAction, {} as PortalLoginState);
  const [proof, verify, verifying] = useActionState(jobsVerifyEmailAction, {} as PortalLoginState);
  const panel = useViewMotion<HTMLFormElement>(state.challengeId ? "verify" : "request");
  return <AccountLayout paths={paths} mode="verify" title="Verify your email." description="Request a fresh code using your registered phone number and email.">
    {state.message && <Feedback>{state.message}</Feedback>}
    {!state.challengeId ? <Form ref={panel} action={action} className={styles.form} aria-busy={pending}><fieldset disabled={pending}><PhoneField prefix="verify" /><div className={styles.field}><label htmlFor="verify-email">Registered email</label><TextField id="verify-email" name="email" type="email" autoComplete="email" isRequired /></div><PinField label="PIN if you created one earlier (optional)" required={false} /><SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Please wait..." endContent={<ArrowRight size={18} />}>Request code</SubmitButton></fieldset>{state.error && <Feedback tone="danger">{state.error}</Feedback>}</Form> : <Form ref={panel} action={verify} className={styles.form} aria-busy={verifying}><fieldset disabled={verifying}><HiddenField name="challengeId" value={state.challengeId} /><div className={styles.field}><label htmlFor="jobs-code">Email code</label><SixDigitField id="jobs-code" name="code" autoComplete="one-time-code" isRequired /></div><SubmitButton color="primary" className={styles.button} pending={verifying} pendingLabel="Verifying..." endContent={<ArrowRight size={18} />}>Verify and continue</SubmitButton></fieldset>{proof.error && <Feedback tone="danger">{proof.error}</Feedback>}</Form>}
  </AccountLayout>;
}
