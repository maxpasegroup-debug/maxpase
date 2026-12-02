"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { SixDigitField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";

import { useActionState } from "react";
import { activateJobsDirectorAction, resendJobsDirectorMobileCodeAction, verifyJobsDirectorEmailAction, type JobsDirectorActivationState } from "@server/view-actions/ssr-function";

const initial: JobsDirectorActivationState = {};
export function JobsDirectorActivationForm({ challengeId, emailVerified, emailOnly, login }: { challengeId: string; emailVerified: boolean; emailOnly: boolean; login: string }) {
  const [emailState, verifyEmail, verifyingEmail] = useActionState(verifyJobsDirectorEmailAction, initial);
  const [activationState, activate, activating] = useActionState(activateJobsDirectorAction, initial);
  const [resendState, resend, resending] = useActionState(resendJobsDirectorMobileCodeAction, initial);
  const verified = emailVerified || !!emailState.emailVerified || !!resendState.emailVerified;
  const phoneChallengeId = emailState.phoneChallengeId ?? resendState.phoneChallengeId;
  const activationChallenge = emailOnly ? challengeId : verified && phoneChallengeId;
  if (activationState.message) return <Feedback>{activationState.message} <Link href={login}>Sign in</Link></Feedback>;
  return <div className="business-form">
    {!emailOnly && !verified && <Form action={verifyEmail}><HiddenField name="challengeId" value={challengeId}/><SixDigitField name="code" autoComplete="one-time-code" isRequired label="Six-digit email code" />{emailState.error && <Feedback tone="danger">{emailState.error}</Feedback>}{emailState.message && <Feedback>{emailState.message}</Feedback>}<SubmitButton pending={verifyingEmail} pendingLabel="Verifying..." isDisabled={!challengeId}>Verify email</SubmitButton></Form>}
    {!emailOnly && verified && !phoneChallengeId && <><Feedback>Email verified. Send a one-time code to the appointed mobile number.</Feedback>{emailState.error && <Feedback tone="danger">{emailState.error}</Feedback>}<Form action={resend}><HiddenField name="challengeId" value={challengeId}/>{resendState.error && <Feedback tone="danger">{resendState.error}</Feedback>}{resendState.message && <Feedback>{resendState.message}</Feedback>}<SubmitButton pending={resending} pendingLabel="Sending..." isDisabled={!challengeId}>Send mobile code</SubmitButton></Form></>}
    {activationChallenge && <Form action={activate}>
      <HiddenField name="challengeId" value={activationChallenge}/>
      {emailOnly && <HiddenField name="method" value="email"/>}
      <SixDigitField name="code" autoComplete="one-time-code" isRequired label={emailOnly ? "Six-digit email code" : "Six-digit mobile code"} />
      <SixDigitField name="pin" type="password" autoComplete="new-password" isRequired label="Create your six-digit NICEJOBS PIN" />
      <SixDigitField name="confirmPin" type="password" autoComplete="new-password" isRequired label="Confirm PIN" />
      {activationState.error && <Feedback tone="danger">{activationState.error}</Feedback>}
      <SubmitButton pending={activating} pendingLabel="Activating...">{emailOnly ? "Verify email and activate" : "Verify mobile and activate"}</SubmitButton>
    </Form>}
    {!emailOnly && verified && phoneChallengeId && <Form action={resend}><HiddenField name="challengeId" value={challengeId}/><SubmitButton pending={resending} pendingLabel="Sending...">Resend mobile code</SubmitButton>{resendState.error && <Feedback tone="danger">{resendState.error}</Feedback>}</Form>}
    {!challengeId && <Feedback tone="danger">This appointment link is missing or invalid. Ask the MAXPASE Boss to resend it.</Feedback>}
  </div>;
}
