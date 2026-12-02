"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";
import { jobsActivatePinAction, type PortalLoginState } from "@server/view-actions/ssr-function";
import { AccountLayout, type JobsAuthPaths } from "../jobs-ui/account-layout";
import { PhoneField } from "../jobs-ui/phone-field";
import { PinField } from "../jobs-ui/pin-field";
import styles from "../jobs-ui/account.module.css";

export function JobsActivatePinForm({ paths }: { paths: JobsAuthPaths }) {
  const [state, action, pending] = useActionState(jobsActivatePinAction, {} as PortalLoginState);
  const [pin, setPin] = useState(""), [confirm, setConfirm] = useState("");
  return <AccountLayout paths={paths} mode="signup" title="Set up phone sign-in." description="Your existing account is verified. Add a phone number and six-digit PIN. You will then sign in again with your new PIN.">
    <Form action={action} className={styles.form} aria-busy={pending} onSubmit={event => { if (pin !== confirm) event.preventDefault(); }}><fieldset disabled={pending}><PhoneField prefix="activate" /><PinField label="Create six-digit PIN" onChange={setPin} /><PinField name="confirmPin" label="Confirm PIN" onChange={setConfirm} /><p className={styles.hint}>We cannot mark this phone as verified until phone verification is configured.</p><SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Saving..." isDisabled={Boolean(confirm) && pin !== confirm} endContent={<ArrowRight size={18} />}>Activate phone sign-in</SubmitButton></fieldset>{state.error && <Feedback tone="danger">{state.error}</Feedback>}</Form>
  </AccountLayout>;
}
