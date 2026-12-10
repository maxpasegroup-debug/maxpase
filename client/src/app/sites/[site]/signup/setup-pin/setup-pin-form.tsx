"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { finishPinSetup, registerWithPin, signInWithPin, useAccountForm } from "../../../jobs-ui/account-submission";
import { AccountLayout, type JobsAuthPaths } from "../../../jobs-ui/account-layout";
import { SignupProgress } from "../signup-progress";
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
  return <AccountLayout paths={paths} focusOnMount mode="login" title="Continue with your PIN"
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
  const [accepted, setAccepted] = useState(false);
  const validPin = /^\d{6}$/.test(pin) && pin === confirm;
  if (applicant && state.contactConflict) {
    return <SignInAfterSignup paths={paths} applicant={applicant} onEditDetails={onEditDetails}/>;
  }
  return <AccountLayout paths={paths} focusOnMount={Boolean(applicant)} mode="signup" title={step === "pin" ? "Create your PIN" : "Review the terms"} description={step === "pin" ? "Choose a six-digit PIN to sign in to your workspace." : "Read and accept the terms to finish creating your account."}>
    <SignupProgress current={step === "pin" ? "PIN" : "Terms"} />
    <Form action={action} className={styles.form} aria-busy={pending} onSubmit={event => {
      if (step === "terms" && validPin) return submit(event);
      event.preventDefault();
      if (validPin) setStep("terms");
    }}><fieldset disabled={pending}>
      {applicant && <>{Object.entries(applicant).map(([name, value]) => <HiddenField key={name} name={name} value={value} />)}<HiddenField name="acknowledge" value="on" /></>}
      <div hidden={step !== "pin"}>
        <div className={styles.pinPair}><PinField autoComplete="new-password" label="Create six-digit PIN" onChange={setPin} /><PinField autoComplete="new-password" error={confirm && pin !== confirm ? "PINs do not match." : undefined} name="confirmPin" label="Confirm PIN" onChange={setConfirm} /></div>
        <div className={styles.stepActions}>{onBack && <SignupBackButton onBack={onBack} />}<Button color="primary" type={step === "pin" ? "submit" : "button"} className={styles.button} isDisabled={!validPin}>Continue<ArrowRight size={18} /></Button></div>
      </div>
      {step === "terms" && <>
        <div className={styles.policyLinks}><Link href={`${paths.home.replace(/\/$/, "")}/terms`} target="_blank" rel="noreferrer">Terms &amp; Conditions</Link>
          <Link href={`${paths.home.replace(/\/$/, "")}/privacy`} target="_blank" rel="noreferrer">Privacy Policy</Link></div>
        <Checkbox value="on" className={styles.acknowledge} classNames={{ wrapper: styles.checkboxMark }} name="acceptLegal" isSelected={accepted} onValueChange={setAccepted} isRequired><span>I have read and agree to the Terms &amp; Conditions and Privacy Policy.</span></Checkbox>
        <div className={styles.stepActions}><SignupBackButton onBack={() => setStep("pin")} /><SubmitButton color="primary" className={styles.button} pending={pending} pendingLabel="Finishing registration..." endContent={<ArrowRight size={18} />}>Agree and create account</SubmitButton></div>
      </>}
    </fieldset><SignupIssue state={state} paths={paths} onEditDetails={onEditDetails} /></Form>
  </AccountLayout>;
}
