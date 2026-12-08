"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { JobsVerificationForm } from "../verify-email-form";
import { Anchor, Link } from "@client/components/ui/navigation";
import { startTransition, useActionState, useState } from "react";
import { ArrowRight, MailCheck } from "lucide-react";
import { jobsPhoneSignupAction, type PortalLoginState } from "@server/view-actions/ssr-function";
import { AccountLayout, type JobsAuthPaths } from "../../jobs-ui/account-layout";
import { PhoneField } from "../../jobs-ui/phone-field";
import styles from "../../jobs-ui/account.module.css";

import { SignupIssue } from "./signup-issue";
import { SignupBackButton } from "./signup-back-button";
import { SetupPinForm } from "./setup-pin/setup-pin-form";

export function ApplicantPhoneSignupForm({ paths, localPinSignup }: { paths: JobsAuthPaths; localPinSignup: boolean }) {
  const [state, action, pending] = useActionState(jobsPhoneSignupAction, {} as PortalLoginState);
  const [step, setStep] = useState<"details" | "mobile" | "email" | "pin">("details");
  const [details, setDetails] = useState({ displayName: "", country: "IN", nationalNumber: "" });
  const [email, setEmail] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  if (localPinSignup && step === "pin") return <SetupPinForm paths={paths} applicant={{ ...details, email }} onBack={() => setStep("email")} onEditDetails={() => setStep("details")} />;
  if (state.pendingVerification) return <JobsVerificationForm initialChallenge={state.challengeId} deliveryError={state.error} paths={paths} />;
  return <AccountLayout paths={paths} mode="signup" title={step === "email" ? (localPinSignup ? "Add your email" : "Verify your contact.") : "Create your account"} description={step === "email" ? (localPinSignup ? "Enter your email, then choose your PIN." : "Add an email you can open now. We’ll send a verification link and a six-digit code.") : step === "mobile" ? "Which mobile number will you use to sign in?" : "What is your full name?"}>
    <ol className={styles.steps} aria-label="Account setup progress"><li aria-current={step === "details" ? "step" : undefined}>Your details</li><li aria-current={step === "email" ? "step" : undefined}>Email</li><li>PIN</li><li>Terms</li></ol>
    {step === "details" || step === "mobile" ? <Form method="post" key={step} className={styles.form} onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); if (step === "details") { setDetails({ ...details, displayName: String(data.get("displayName") ?? "") }); setStep("mobile"); return; } setDetails({ ...details, country: String(data.get("country") ?? ""), nationalNumber: String(data.get("nationalNumber") ?? "") }); setStep("email"); }}>
      {step === "details" ? <div className={styles.field}><label htmlFor="jobs-name">Full name</label>
        <TextField id="jobs-name" name="displayName" defaultValue={details.displayName}
          autoComplete="name" minLength={2} maxLength={120} isRequired
          validate={value => value && value.trim().length < 2 ? "Enter at least two characters for your name." : null} />
      </div> : <PhoneField prefix="signup" initialCountry={details.country} initialNumber={details.nationalNumber} />}
      <div className={styles.stepActions}>
        {step === "mobile" && <SignupBackButton onBack={() => setStep("details")} />}
        <Button type="submit" color="primary" className={styles.button}>Continue<ArrowRight size={18} /></Button>
      </div>
    </Form> : <Form onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      if (localPinSignup) { setStep("pin"); return; }
      const data = new FormData(event.currentTarget);
      startTransition(() => action(data));
    }} action={action} className={styles.form} aria-busy={pending}><fieldset disabled={pending}>
      <HiddenField name="displayName" value={details.displayName} /><HiddenField name="country" value={details.country} /><HiddenField name="nationalNumber" value={details.nationalNumber} />
      <div className={styles.field}><label htmlFor="jobs-email">Email address</label><TextField id="jobs-email" value={email} onChange={event => setEmail(event.target.value)} name="email" type="email" autoComplete="email" maxLength={254} isRequired autoFocus />{!localPinSignup && <p className={styles.hint}>Use this email if you need to reset your PIN.</p>}</div>
      <p className={styles.notice}>We use your details to process applications. An account does not guarantee employment. Phone ownership is not yet verified.</p>
      <Checkbox value="on" className={styles.acknowledge} name="acknowledge" isSelected={acknowledged} onChange={event => setAcknowledged(event.target.checked)} isRequired><span>I understand how my applicant account will be used.</span></Checkbox>
      <div className={styles.stepActions}><SignupBackButton onBack={() => setStep("mobile")} /><SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Sending code...">{localPinSignup ? "Continue to PIN" : "Verify email"}<ArrowRight size={18} /></SubmitButton></div>
    </fieldset><SignupIssue state={state} paths={paths} onEditDetails={() => setStep("details")} /></Form>}
    <p className={styles.switch}>Already have an account? <Link href={paths.login} scroll={false} replace>Sign in</Link></p>
    {(step !== "email" || localPinSignup) && <Anchor className={styles.verifyEmailButton} href={paths.login.replace(/\/login$/, "/verify-email")}><MailCheck size={16} aria-hidden="true"/>Verify email</Anchor>}
  </AccountLayout>;
}
