"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { activateJobsDirectorAction, resendJobsDirectorMobileCodeAction, verifyJobsDirectorEmailAction, type JobsDirectorActivationState } from "@server/view-actions/ssr-function";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { SixDigitField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import { PinField } from "@client/app/sites/jobs-ui/pin-field";
import styles from "@client/app/sites/jobs-ui/account.module.css";

const initial: JobsDirectorActivationState = {};

export function JobsDirectorActivationForm({ challengeId, emailVerified, emailOnly, login }: { challengeId: string; emailVerified: boolean; emailOnly: boolean; login: string }) {
  const [emailState, verifyEmail, verifyingEmail] = useActionState(verifyJobsDirectorEmailAction, initial);
  const [activationState, activate, activating] = useActionState(activateJobsDirectorAction, initial);
  const [resendState, resend, resending] = useActionState(resendJobsDirectorMobileCodeAction, initial);
  const [emailCode, setEmailCode] = useState("");
  const [activationCode, setActivationCode] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = Boolean(confirm && pin !== confirm);
  const verified = emailVerified || !!emailState.emailVerified || !!resendState.emailVerified;
  const phoneChallengeId = emailState.phoneChallengeId ?? resendState.phoneChallengeId;
  const activationChallenge = emailOnly ? challengeId : verified && phoneChallengeId;
  function submit(event: FormEvent<HTMLFormElement>, send: (form: FormData) => void) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    startTransition(() => send(fields));
  }
  const signIn = <p className={styles.switch}><Link href={login}>Back to admin sign-in</Link></p>;

  if (activationState.message) return <><Feedback>{activationState.message}</Feedback>{signIn}</>;
  if (!challengeId) return <><Feedback tone="danger">This appointment link is missing or invalid. Ask the person who invited you to resend it.</Feedback>{signIn}</>;

  return <div className={styles.form}>
    {!emailOnly && !verified && <Form className={styles.form} action={verifyEmail} onSubmit={event => submit(event, verifyEmail)} aria-busy={verifyingEmail}>
      <HiddenField name="challengeId" value={challengeId}/>
      <SixDigitField name="code" autoComplete="one-time-code" isRequired label="Six-digit email code" value={emailCode} onValueChange={setEmailCode}/>
      {emailState.error && <Feedback tone="danger">{emailState.error}</Feedback>}
      {emailState.message && <Feedback>{emailState.message}</Feedback>}
      <SubmitButton className={styles.button} pending={verifyingEmail} pendingLabel="Verifying…">Verify email</SubmitButton>
    </Form>}
    {!emailOnly && verified && !phoneChallengeId && <Feedback>Email verified. Send a one-time code to the appointed mobile number.</Feedback>}
    {emailState.error && verified && <Feedback tone="danger">{emailState.error}</Feedback>}
    {activationChallenge && <Form className={styles.form} action={activate} onSubmit={event => submit(event, activate)} aria-busy={activating}>
      <HiddenField name="challengeId" value={activationChallenge}/>
      {emailOnly && <HiddenField name="method" value="email"/>}
      <SixDigitField name="code" autoComplete="one-time-code" isRequired label={emailOnly ? "Six-digit email code" : "Six-digit mobile code"} value={activationCode} onValueChange={setActivationCode}/>
      <PinField label="Create your six-digit PIN" autoComplete="new-password" onChange={setPin} value={pin}/>
      <PinField name="confirmPin" label="Confirm PIN" autoComplete="new-password" onChange={setConfirm} value={confirm} error={mismatch ? "PINs do not match." : undefined}/>
      {activationState.error && <Feedback tone="danger">{activationState.error}</Feedback>}
      <SubmitButton className={styles.button} pending={activating} isDisabled={mismatch} pendingLabel="Activating…">{emailOnly ? "Verify email and activate" : "Verify mobile and activate"}</SubmitButton>
    </Form>}
    {!emailOnly && verified && <Form className={styles.form} action={resend} aria-busy={resending}>
      <HiddenField name="challengeId" value={challengeId}/>
      {resendState.error && <Feedback tone="danger">{resendState.error}</Feedback>}
      {resendState.message && <Feedback>{resendState.message}</Feedback>}
      <SubmitButton className={styles.button} pending={resending} pendingLabel="Sending…">{phoneChallengeId ? "Resend mobile code" : "Send mobile code"}</SubmitButton>
    </Form>}
    {signIn}
  </div>;
}
