"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Checkbox, Modal, ModalContent, Button } from "@client/components/ui/primitives";
import { useLaunchReady } from "@client/components/ui/app-motion";
import { MotionPanel } from "@client/components/ui/view-motion";
import { Link } from "@client/components/ui/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { jobsChangeRecoveryEmailAction, jobsPhoneSignupAction, jobsResendVerificationAction, jobsVerifyEmailAction, type PortalLoginState } from "@server/view-actions/ssr-function";
import { AccountLayout, type JobsAuthPaths } from "../../jobs-ui/account-layout";
import { PhoneField } from "../../jobs-ui/phone-field";
import styles from "../../jobs-ui/account.module.css";

import { SignupIssue } from "./signup-issue";
import { SignupBackButton } from "./signup-back-button";
import { SetupPinForm } from "./setup-pin/setup-pin-form";

function VerifyEmail({ challengeId, deliveryError, paths }: { challengeId?: string; deliveryError?: string; paths: JobsAuthPaths }) {
  const ready = useLaunchReady();
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState<"code" | "resend" | "edit">(challengeId && !deliveryError ? "code" : "resend");
  const [proof, verify, verifying] = useActionState(jobsVerifyEmailAction, {} as PortalLoginState);
  const [resend, requestCode, requesting] = useActionState(jobsResendVerificationAction, {} as PortalLoginState);
  const [changed, changeEmail, changing] = useActionState(jobsChangeRecoveryEmailAction, {} as PortalLoginState);
  const activeChallenge = changed.deliveryPending ? undefined : changed.challengeId ?? resend.challengeId ?? challengeId;
  const undelivered = Boolean(deliveryError && !resend.challengeId && !changed.challengeId);
  useEffect(() => { if (changed.challengeId || resend.challengeId) setMode("code"); }, [changed.challengeId, resend.challengeId]);
  useEffect(() => { if (changed.deliveryPending) setMode("resend"); }, [changed.deliveryPending]);
  return <AccountLayout paths={paths} mode="signup" title="Verify your email." description="After verification, you can create your six-digit PIN.">
    <Feedback>Your account is saved. Verification is required before sign-in.</Feedback>
    <p className={styles.switch}>Closed this window? <Link href={paths.login.replace(/\/login$/, "/verify-email")}>Continue verification</Link></p>
    <Modal isOpen={ready && open} onOpenChange={setOpen} isDismissable={false} hideCloseButton scrollBehavior="inside" aria-label="Verify your email">
      <ModalContent className={styles.verificationDialog}>
      <div className={styles.verificationHeader}><div><p className={styles.eyebrow}>RECOVERY EMAIL</p><h2 id="verify-title">Verify your email</h2></div><Button type="button" className={styles.dialogClose} title="Continue later" aria-label="Continue later" onPress={() => setOpen(false)}><X size={20} /></Button></div>
      <p className={styles.dialogIntro}>{activeChallenge && !undelivered ? "Enter the six-digit code sent to your recovery email." : "Your account is saved. Request a new code when email delivery is available."}</p>
      {deliveryError && <Feedback tone="danger">{deliveryError}</Feedback>}
      {changed.deliveryPending && changed.error && <Feedback tone="danger">{changed.error}</Feedback>}
      <nav className={styles.verifyChoices} aria-label="Email verification options">
        {activeChallenge && !undelivered && <Button type="button" aria-current={mode === "code" ? "page" : undefined} onClick={() => setMode("code")}>Enter code</Button>}
        <Button type="button" aria-current={mode === "resend" ? "page" : undefined} onClick={() => setMode("resend")}>Resend code</Button>
        <Button type="button" aria-current={mode === "edit" ? "page" : undefined} onClick={() => setMode("edit")}>Edit email</Button>
      </nav>
      <MotionPanel view={mode}>
        {mode === "code" && activeChallenge && <Form action={verify} className={styles.form} aria-busy={verifying}><fieldset disabled={verifying}><HiddenField name="challengeId" value={activeChallenge} /><div className={styles.field}><label htmlFor="signup-code">Email code</label><SixDigitField id="signup-code" name="code" autoComplete="one-time-code" isRequired autoFocus /></div><SubmitButton color="primary" className={styles.button} pending={verifying} pendingLabel="Verifying..." endContent={<ArrowRight size={18} />}>Verify and create PIN</SubmitButton></fieldset>{proof.error && <Feedback tone="danger">{proof.error}</Feedback>}</Form>}
        {mode === "resend" && <Form action={requestCode} className={styles.form} aria-busy={requesting}><fieldset disabled={requesting}><PhoneField prefix="resend" /><div className={styles.field}><label htmlFor="resend-email">Registered email</label><TextField id="resend-email" name="email" type="email" autoComplete="email" isRequired /></div><SubmitButton color="primary" className={styles.button} pending={requesting} pendingLabel="Requesting..." endContent={<ArrowRight size={18} />}>Send a new code</SubmitButton></fieldset>{resend.error && <Feedback tone="danger">{resend.error}</Feedback>}{resend.message && <Feedback>{resend.message}</Feedback>}</Form>}
        {mode === "edit" && <Form action={changeEmail} className={styles.form} aria-busy={changing}><fieldset disabled={changing}><HiddenField name="challengeId" value={activeChallenge ?? ""} /><div className={styles.field}><label htmlFor="corrected-email">New recovery email</label><TextField id="corrected-email" name="email" type="email" autoComplete="email" maxLength={254} isRequired /></div><SubmitButton color="primary" className={styles.button} pending={changing} pendingLabel="Updating..." isDisabled={!activeChallenge} endContent={<ArrowRight size={18} />}>Update email and send code</SubmitButton></fieldset>{changed.error && !changed.deliveryPending && <Feedback tone="danger">{changed.error}</Feedback>}{changed.message && <Feedback>{changed.message}</Feedback>}</Form>}
      </MotionPanel>
    </ModalContent>
    </Modal>
  </AccountLayout>;
}

export function ApplicantPhoneSignupForm({ paths, localPinSignup, focusName = false }: { paths: JobsAuthPaths; localPinSignup: boolean; focusName?: boolean }) {
  const [state, action, pending] = useActionState(jobsPhoneSignupAction, {} as PortalLoginState);
  const [step, setStep] = useState<"details" | "mobile" | "email" | "pin">("details");
  const [details, setDetails] = useState({ displayName: "", country: "IN", nationalNumber: "" });
  const [email, setEmail] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  if (localPinSignup && step === "pin") return <SetupPinForm paths={paths} applicant={{ ...details, email }} onBack={() => setStep("email")} onEditDetails={() => setStep("details")} />;
  if (state.pendingVerification) return <VerifyEmail challengeId={state.challengeId} deliveryError={state.error} paths={paths} />;
  return <AccountLayout paths={paths} mode="signup" title={step === "email" ? (localPinSignup ? "Add your email" : "Verify your contact.") : "Create your account"} description={step === "email" ? (localPinSignup ? "Enter your email, then choose your PIN." : "Add an email you can open now. We will send a six-digit code.") : step === "mobile" ? "Which mobile number will you use to sign in?" : "What is your full name?"}>
    <ol className={styles.steps} aria-label="Account setup progress"><li aria-current={step === "details" ? "step" : undefined}>Your details</li><li aria-current={step === "email" ? "step" : undefined}>Email</li><li>PIN</li><li>Terms</li></ol>
    {step === "details" || step === "mobile" ? <Form method="post" key={step} className={styles.form} onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); if (step === "details") { setDetails({ ...details, displayName: String(data.get("displayName") ?? "") }); setStep("mobile"); return; } setDetails({ ...details, country: String(data.get("country") ?? ""), nationalNumber: String(data.get("nationalNumber") ?? "") }); setStep("email"); }}>
      {step === "details" ? <div className={styles.field}><label htmlFor="jobs-name">Full name</label>
        <TextField id="jobs-name" autoFocus={focusName} name="displayName" defaultValue={details.displayName}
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
      <div className={styles.field}><label htmlFor="jobs-email">Email address</label><TextField id="jobs-email" value={email} onChange={event => setEmail(event.target.value)} name="email" type="email" autoComplete="email" maxLength={254} isRequired autoFocus />{!localPinSignup && <p className={styles.hint}>We’ll send a code here. This email can also help you reset your PIN.</p>}</div>
      <p className={styles.notice}>We use your details to process applications. An account does not guarantee employment. Phone ownership is not yet verified.</p>
      <Checkbox value="on" className={styles.acknowledge} name="acknowledge" isSelected={acknowledged} onChange={event => setAcknowledged(event.target.checked)} isRequired><span>I understand how my applicant account will be used.</span></Checkbox>
      <div className={styles.stepActions}><SignupBackButton onBack={() => setStep("mobile")} /><SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Sending code...">{localPinSignup ? "Continue to PIN" : "Send email code"}<ArrowRight size={18} /></SubmitButton></div>
    </fieldset><SignupIssue state={state} paths={paths} onEditDetails={() => setStep("details")} /></Form>}
    <p className={styles.switch}>Already have an account? <Link href={paths.login} scroll={false} replace>Sign in</Link> {!localPinSignup && <Link href={paths.login.replace(/\/login$/, "/verify-email")}>Verify email</Link>}</p>
  </AccountLayout>;
}
