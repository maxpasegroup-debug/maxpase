"use client";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { TextField } from "@client/components/ui/form-fields";
import { JobsCodeFields } from "../jobs-ui/email-code-fields";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Anchor, Link } from "@client/components/ui/navigation";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { jobsPinResetAction } from "@server/view-actions/ssr-function";
import { signInWithPin, useAccountForm } from "../jobs-ui/account-submission";
import { AccountLayout, type JobsAuthPaths } from "../jobs-ui/account-layout";
import { PhoneField } from "../jobs-ui/phone-field";
import { PinField } from "../jobs-ui/pin-field";
import styles from "../jobs-ui/account.module.css";

export function JobsPhoneAuthForm({ paths, reset = false, admin = false }: { paths: JobsAuthPaths; reset?: boolean; admin?: boolean }) {
  const { state, action, pending, submit, restart } = useAccountForm(reset ? jobsPinResetAction : signInWithPin);
  const [pin, setPin] = useState(""), [confirm, setConfirm] = useState("");
  const resetPath = paths.login.replace(/\/login$/, "/reset-password");
  const verifyPath = paths.login.replace(/\/login$/, "/verify-email");
  useEffect(() => {
    if (admin || reset) return;
    function openVerificationLink() {
      const fragment = window.location.hash;
      if (new URLSearchParams(fragment.slice(1)).get("verify")) {
        window.location.replace(verifyPath + fragment);
      }
    }
    openVerificationLink();
    window.addEventListener("hashchange", openVerificationLink);
    return () => window.removeEventListener("hashchange", openVerificationLink);
  }, [admin, reset, verifyPath]);
  const verifying = reset && Boolean(state.challengeId);
  return <AccountLayout paths={paths} recovery={reset} mode={reset ? "reset" : admin ? "admin" : "login"} title={state.complete ? "PIN changed." : reset ? verifying ? "Check your email." : "Reset your PIN." : admin ? "Admin sign in" : "Welcome back"} description={state.complete ? "You can now sign in with your new six-digit PIN." : reset ? verifying ? "Enter the code from your registered email and choose a new PIN." : "Enter your registered email address. We will send a recovery code if the account is eligible." : admin ? "Enter your administrator mobile number and PIN." : "Enter your mobile number and PIN to sign in."}>
    {state.message && <Feedback tone={state.complete ? "success" : "primary"}>{state.message}</Feedback>}
    {!state.complete && <Form action={action} className={styles.form} aria-busy={pending} onSubmit={event => {
      if (verifying && pin !== confirm) event.preventDefault();
      else submit(event);
    }}>
      <fieldset disabled={pending}>
        {verifying ? <><JobsCodeFields challengeId={state.challengeId!}/><PinField autoComplete="new-password" label="New six-digit PIN" onChange={setPin} /><PinField autoComplete="new-password" error={confirm && pin !== confirm ? "PINs do not match." : undefined} name="confirmPin" label="Confirm new PIN" onChange={setConfirm} /></> : reset ? <div className={styles.field}><label htmlFor="jobs-recovery-email">Registered email address</label><TextField id="jobs-recovery-email" name="email" type="email" maxLength={254} autoComplete="email" isRequired /></div> : <><PhoneField prefix="login" /><PinField labelAction={<Link href={resetPath}>Forgot PIN?</Link>}/></>}
        <SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel={reset ? verifying ? "Changing PIN…" : "Sending code…" : "Signing in…"} isDisabled={verifying && Boolean(confirm) && pin !== confirm} endContent={<ArrowRight size={18} aria-hidden="true"/>}>{reset ? verifying ? "Change PIN" : "Send recovery code" : "Sign in"}</SubmitButton>
      </fieldset>
      {state.error && <div><Feedback tone="danger">{state.error}</Feedback>{!reset && <div className={styles.issueActions}><Link href={paths.home.replace(/\/$/, "") + "/contact"}>Contact support</Link></div>}</div>}
    </Form>}
    {reset ? <p className={styles.switch}><Link href={paths.login}>{state.complete ? "Sign in with your new PIN" : "Back to sign in"}</Link>{verifying && <Button type="button" variant="light" className={styles.restart} isDisabled={pending} onPress={() => {
      setPin(""); setConfirm(""); restart();
    }}>Request a new code</Button>}</p> : !admin && <nav className={styles.accountOptions} aria-label="Registration options">
      <span>New to Nice Jobs? <Anchor href={paths.signup}>Create an account</Anchor></span>
      <Anchor href={verifyPath}>Continue email verification</Anchor>
    </nav>}
  </AccountLayout>;
}
