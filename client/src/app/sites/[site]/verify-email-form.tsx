"use client";

import { startTransition, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useCsrf } from "@client/components/ui/csrf";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { jobsChangeRecoveryEmailAction, jobsResendVerificationAction } from "@server/view-actions/ssr-function";
import { AccountLayout, type JobsAuthPaths } from "../jobs-ui/account-layout";
import { useAccountForm, verifyRegistrationEmail } from "../jobs-ui/account-submission";
import { SignupProgress } from "./signup/signup-progress";
import { PhoneField } from "../jobs-ui/phone-field";
import { PinField } from "../jobs-ui/pin-field";
import styles from "../jobs-ui/account.module.css";

export function JobsVerificationForm({ paths, initialChallenge, deliveryError, focusOnMount = false }: {
  paths: JobsAuthPaths; initialChallenge?: string; deliveryError?: string; focusOnMount?: boolean;
}) {
  const [mode, setMode] = useState<"code" | "resend" | "edit">(deliveryError ? "resend" : "code");
  const [challenge, setChallenge] = useState(initialChallenge);
  const [editable, setEditable] = useState(Boolean(initialChallenge));
  const [notice, setNotice] = useState<{ message: string; tone: "danger" | "success" } | null>(deliveryError ? { message: deliveryError, tone: "danger" } : null);
  const { state: proof, action: verify, pending: verifying, submit, restart: clearProof } = useAccountForm(verifyRegistrationEmail);
  const csrf = useCsrf();
  useEffect(() => {
    function verifyLink() {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("verify");
      if (!token || !csrf) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      const data = new FormData();
      data.set("_csrf", csrf);
      data.set("token", token);
      startTransition(() => verify(data));
    }
    verifyLink();
    window.addEventListener("hashchange", verifyLink);
    return () => window.removeEventListener("hashchange", verifyLink);
  }, [csrf, verify]);

  const { state: delivery, action: deliver, pending: requesting, submit: submitDelivery, restart: clearDelivery } = useAccountForm(async (_state, form) => {
    const edit = form.get("intent") === "edit";
    const result = edit ? await jobsChangeRecoveryEmailAction({}, form) : await jobsResendVerificationAction({}, form);
    if (result.challengeId) {
      // Resending can replace the code without replacing the signup proof cookie.
      // A reload can verify the new code by email using the same public form.
      const url = new URL(window.location.href);
      if (edit) url.searchParams.delete("delivery");
      else url.searchParams.set("delivery", "resent");
      window.history.replaceState(window.history.state, "", url);
      setChallenge(result.challengeId);
      setEditable(edit);
      setNotice(result.message ? { message: result.message, tone: "success" } : null);
      clearProof();
      setMode("code");
    } else if (result.deliveryPending) {
      setChallenge(undefined);
      setEditable(false);
      setMode("resend");
    }
    return result;
  });
  function selectMode(next: typeof mode) {
    if (next === mode) return;
    clearDelivery();
    clearProof();
    setNotice(null);
    setMode(next);
  }

  return <AccountLayout paths={paths} focusOnMount={focusOnMount} mode="verify" title="Verify your email"
    description={mode === "code" ? "Use the code below or open the verification link in your email."
      : mode === "edit" ? "Enter the address where you want to receive your verification email." : "Confirm your registration details to request another verification email."}>
    <SignupProgress current="Email" />
    <div role="group" className={styles.verifyChoices} aria-label="Email verification options">
      <Button type="button" aria-pressed={mode === "code"} isDisabled={verifying || requesting} onPress={() => selectMode("code")}>Enter code</Button>
      <Button type="button" aria-pressed={mode === "resend"} isDisabled={verifying || requesting} onPress={() => selectMode("resend")}>Resend email</Button>
      {editable && <Button type="button" aria-pressed={mode === "edit"} isDisabled={verifying || requesting} onPress={() => selectMode("edit")}>Edit email</Button>}
    </div>
    {notice && <Feedback tone={notice.tone}>{notice.message}</Feedback>}
    {mode === "code" ? <Form action={verify} onSubmit={submit} className={styles.form} aria-busy={verifying}>
      <fieldset disabled={verifying}>
        {challenge ? <HiddenField name="challengeId" value={challenge}/> : <div className={styles.field}>
          <label htmlFor="verification-address">Registered email</label>
          <TextField id="verification-address" name="email" type="email" autoComplete="email" maxLength={254} isRequired/>
        </div>}
        <div className={styles.field}><label htmlFor="verification-code">Six-digit verification code</label>
          <SixDigitField id="verification-code" name="code" autoComplete="one-time-code" description="The code and verification link expire in 10 minutes." isRequired/>
        </div>
        <SubmitButton color="primary" className={styles.button} pending={verifying} pendingLabel="Verifying…" endContent={<ArrowRight size={18}/>}>Verify and continue</SubmitButton>
      </fieldset>
      {proof.error && <Feedback tone="danger">{proof.error}</Feedback>}
    </Form> : <Form key={mode} action={deliver} onSubmit={event => { setNotice(null); submitDelivery(event); }} className={styles.form} aria-busy={requesting}>
      <fieldset disabled={requesting}>
        <HiddenField name="intent" value={mode}/>
        {mode === "resend" ? <PhoneField prefix="resend"/> : <HiddenField name="challengeId" value={challenge ?? ""}/>}
        <div className={styles.field}><label htmlFor="delivery-address">{mode === "edit" ? "New recovery email" : "Registered email"}</label>
          <TextField id="delivery-address" name="email" type="email" maxLength={254} autoComplete="email" isRequired/>
        </div>
        {mode === "resend" && <PinField label="PIN if you created one earlier (optional)" required={false}/>}
        <SubmitButton color="primary" className={styles.button} pending={requesting} pendingLabel="Sending…">{mode === "edit" ? "Update email and send" : "Send verification email"}</SubmitButton>
      </fieldset>
      {delivery.error && <Feedback tone="danger">{delivery.error}</Feedback>}
    </Form>}
    <p className={styles.switch}>Already verified? <Anchor href={paths.login}>Sign in</Anchor></p>
  </AccountLayout>;
}
