"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { finishPinSetup, registerWithPin, signInWithPin, useAccountForm } from "../../../jobs-ui/account-submission";
import { AccountLayout, type JobsAuthPaths } from "../../../jobs-ui/account-layout";
import { SignupIssue } from "../signup-issue";
import { SignupBackButton } from "../signup-back-button";
import { PinField } from "../../../jobs-ui/pin-field";
import styles from "../../../jobs-ui/account.module.css";

function SignInAfterSignup({ paths, applicant, onEditDetails }: {
  paths: JobsAuthPaths;
  applicant: { country: string; nationalNumber: string };
  onEditDetails?: () => void;
}) {
  const { state, action, pending, submit } = useAccountForm(signInWithPin);
  return <AccountLayout paths={paths} mode="login" title="Continue with your PIN"
    description={`If you already registered with ${applicant.nationalNumber}, enter your original PIN. For a new account, edit your contact details.`}>
    <Form action={action} onSubmit={submit} className={styles.form} aria-busy={pending}>
      <HiddenField name="country" value={applicant.country}/>
      <HiddenField name="nationalNumber" value={applicant.nationalNumber}/>
      <fieldset disabled={pending}>
        <PinField label="Existing six-digit PIN"/>
        <SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Signing in…" endContent={<ArrowRight size={18}/>}>Sign in</SubmitButton>
      </fieldset>
      <SignupIssue state={state} paths={paths}/>
    </Form>
    <div className={styles.issueActions}>
      {onEditDetails && <Button type="button" onClick={onEditDetails}>Edit contact details</Button>}
      <Link href={paths.login.replace(/\/login$/, "/reset-password")}>Forgot PIN?</Link>
      <Link href={paths.home + "#contact"}>Contact support</Link>
    </div>
  </AccountLayout>;
}

export function SetupPinForm({ paths, applicant, onBack, onEditDetails }: { paths: JobsAuthPaths; onBack?: () => void; onEditDetails?: () => void; applicant?: { displayName: string; country: string; nationalNumber: string; email: string } }) {
  const { state, action, pending, submit } = useAccountForm(applicant ? registerWithPin : finishPinSetup);
  const [pin, setPin] = useState(""), [confirm, setConfirm] = useState("");
  const [step, setStep] = useState<"pin" | "terms">("pin");
  if (applicant && state.contactConflict) {
    return <SignInAfterSignup paths={paths} applicant={applicant} onEditDetails={onEditDetails}/>;
  }
  return <AccountLayout paths={paths} mode="signup" title={step === "pin" ? "Create your PIN" : "Review the terms"} description={step === "pin" ? "Choose a six-digit PIN to sign in to your workspace." : "Read and accept the terms to finish creating your account."}>
    <ol className={styles.steps} aria-label="Account setup progress"><li>Your details</li><li>Email</li><li aria-current={step === "pin" ? "step" : undefined}>PIN</li><li aria-current={step === "terms" ? "step" : undefined}>Terms</li></ol>
    <Form action={action} className={styles.form} aria-busy={pending} onSubmit={event => {
      if (step === "terms" && pin === confirm) submit(event);
      else event.preventDefault();
    }}><fieldset disabled={pending}>
      {applicant && <>{Object.entries(applicant).map(([name, value]) => <HiddenField key={name} name={name} value={value} />)}<HiddenField name="acknowledge" value="on" /></>}
      <div hidden={step !== "pin"}>
        <div className={styles.pinPair}><PinField label="Create six-digit PIN" onChange={setPin} /><PinField name="confirmPin" label="Confirm PIN" onChange={setConfirm} /></div>
        {confirm && pin !== confirm && <Feedback tone="danger">PINs do not match.</Feedback>}
        <div className={styles.stepActions}>{onBack && <SignupBackButton onBack={onBack} />}<Button color="primary" type="button" className={styles.button} isDisabled={!/^\d{6}$/.test(pin) || pin !== confirm} onClick={() => setStep("terms")}>Continue<ArrowRight size={18} /></Button></div>
      </div>
      {step === "terms" && <>
        <p><Link href={`${paths.home.replace(/\/$/, "")}/terms`} target="_blank" rel="noreferrer">Terms &amp; Conditions</Link></p>
        <p><Link href={`${paths.home.replace(/\/$/, "")}/privacy`} target="_blank" rel="noreferrer">Privacy Policy</Link></p>
        <Checkbox value="on" className={styles.acknowledge} name="acceptLegal" isRequired><span>I have read and agree to the Terms &amp; Conditions and Privacy Policy.</span></Checkbox>
        <div className={styles.stepActions}><SignupBackButton onBack={() => setStep("pin")} /><SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Finishing registration..." endContent={<ArrowRight size={18} />}>Agree and create account</SubmitButton></div>
      </>}
    </fieldset><SignupIssue state={state} paths={paths} onEditDetails={onEditDetails} /></Form>
  </AccountLayout>;
}
