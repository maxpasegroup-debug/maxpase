"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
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
  const [emailCode, setEmailCode] = useState("");
  const [activationCode, setActivationCode] = useState("");
  const [pin, setPin] = useState(""), [confirm, setConfirm] = useState("");
  const mobileInput = useRef<HTMLInputElement>(null);
  const signInLink = useRef<HTMLAnchorElement>(null);

  const [delivery, sendCode, delivering] = useActionState(async (previous: JobsDirectorActivationState, form: FormData) => {
    const send = form.has("resend") ? resendJobsDirectorMobileCodeAction : verifyJobsDirectorEmailAction;
    const result = await send({}, form);
    if (result.phoneChallengeId !== undefined) setActivationCode("");
    // A cooldown keeps the existing code usable. A replacement or failed delivery supersedes it.
    return { ...result, emailVerified: previous.emailVerified || result.emailVerified,
      phoneChallengeId: result.phoneChallengeId === undefined ? previous.phoneChallengeId : result.phoneChallengeId };
  }, initial);
  const [activation, activate, activating] = useActionState(async (_previous: JobsDirectorActivationState, form: FormData) => ({
    ...await activateJobsDirectorAction({}, form), phoneChallengeId: String(form.get("challengeId"))
  }), initial);
  const verified = emailVerified || delivery.emailVerified;
  const challenge = emailOnly ? challengeId : delivery.phoneChallengeId;
  const busy = activating || delivering;
  const mismatch = Boolean(confirm && pin !== confirm);
  useEffect(() => { if (delivery.phoneChallengeId) mobileInput.current?.focus(); }, [delivery.phoneChallengeId]);
  useEffect(() => { if (activation.message) signInLink.current?.focus(); }, [activation.message]);

  function submit(event: FormEvent<HTMLFormElement>, send: (form: FormData) => void) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    startTransition(() => send(fields));
  }
  const back = <p className={styles.switch}><Link href={login}>Back to admin sign-in</Link></p>;
  if (activation.message) return <div className={styles.form}><Feedback tone="success">{activation.message}</Feedback>
    <Link href={login} ref={signInLink} className={styles.button}>Sign in to admin</Link></div>;
  if (!challengeId) return <><Feedback tone="danger">This appointment link is missing or invalid. Ask the person who invited you to resend it.</Feedback>{back}</>;

  return <div className={styles.form}>
    {!emailOnly && <ol className={styles.steps} aria-label="Activation progress">
      <li aria-current={verified ? undefined : "step"}>{verified ? "Email verified" : "Verify email"}</li>
      <li aria-current={verified ? "step" : undefined}>Mobile and PIN</li>
    </ol>}
    {delivery.message && <Feedback tone="success">{delivery.message}</Feedback>}
    {delivery.error && <Feedback tone="danger">{delivery.error}</Feedback>}
    {!emailOnly && !verified && <Form className={styles.form} action={sendCode} onSubmit={event => submit(event, sendCode)} aria-busy={delivering}>
      <HiddenField name="challengeId" value={challengeId}/>
      <fieldset disabled={busy}>
        <SixDigitField name="code" autoComplete="one-time-code" isRequired label="Six-digit email code" value={emailCode} onValueChange={setEmailCode}/>
        <SubmitButton className={styles.button} pending={delivering} pendingLabel="Verifying…">Verify email</SubmitButton>
      </fieldset>
    </Form>}
    {!emailOnly && verified && !challenge && !delivery.error && <p className={styles.hint}>Send a code to your appointed mobile number to finish activation.</p>}
    {challenge && <Form className={styles.form} action={activate} onSubmit={event => submit(event, activate)} aria-busy={activating}>
      <HiddenField name="challengeId" value={challenge}/>
      {emailOnly && <HiddenField name="method" value="email"/>}
      <fieldset disabled={busy}>
        <SixDigitField name="code" autoComplete="one-time-code" ref={mobileInput} isRequired label={emailOnly ? "Six-digit email code" : "Six-digit mobile code"} value={activationCode} onValueChange={setActivationCode}/>
        <div className={styles.activationPins}>
          <PinField label="Create your six-digit PIN" autoComplete="new-password" onChange={setPin} value={pin}/>
          <PinField name="confirmPin" label="Confirm PIN" autoComplete="new-password" onChange={setConfirm} value={confirm} error={mismatch ? "PINs do not match." : undefined}/>
        </div>
        {activation.error && activation.phoneChallengeId === challenge && <Feedback tone="danger">{activation.error}</Feedback>}
        <SubmitButton className={styles.button} pending={activating} isDisabled={mismatch || delivering} pendingLabel="Activating…">{emailOnly ? "Verify email and activate" : "Verify mobile and activate"}</SubmitButton>
      </fieldset>
    </Form>}
    {!emailOnly && verified && <Form className={styles.form} action={sendCode} onSubmit={event => submit(event, sendCode)} aria-busy={delivering}>
      <HiddenField name="challengeId" value={challengeId}/><HiddenField name="resend" value="yes"/>
      <SubmitButton className={challenge ? styles.secondaryAction : styles.button} pending={delivering} isDisabled={activating} pendingLabel="Sending…">{challenge ? "Resend mobile code" : "Send mobile code"}</SubmitButton>
    </Form>}
    {back}
  </div>;
}
