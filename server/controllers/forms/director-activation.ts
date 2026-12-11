import { ZodError } from "zod";
import { requestPortal } from "@server/services/portals/request";
import { DirectorMobileDeliveryError, niceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { JobsSmsUnavailable } from "@server/services/auth/nicejobs-sms";
import { AccessError } from "@server/services/authorization/engine";
import { RateLimitError } from "@server/services/security/rate-limit";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export type JobsDirectorActivationState = { message?: string; error?: string; phoneChallengeId?: string | null; emailVerified?: boolean };
export async function verifyJobsDirectorEmailAction(_state: JobsDirectorActivationState, form: FormData): Promise<JobsDirectorActivationState> {
  await requestPortal("jobs", true);
  try {
    const result = await niceJobsDirectorInvite.verifyEmail({ challengeId: String(form.get("challengeId") ?? ""), code: String(form.get("code") ?? "") });
    return { phoneChallengeId: result.challengeId, emailVerified: true, message: "Email verified. A mobile code was sent to the appointed number." };
  } catch (error) {
    if (error instanceof DirectorMobileDeliveryError) {
      return { emailVerified: true, error: error.cause instanceof RateLimitError || error.cause instanceof AccessError
        ? error.cause.message : "Your email is verified. We couldn’t send a mobile code. Try again in a few minutes." };
    }
    if (error instanceof AccessError || error instanceof RateLimitError) return { error: error.message };
    if (error instanceof ZodError) return { error: "Enter the six-digit email code." };
    safeDiagnostic("authentication_failed");
    return { error: "Email verification is unavailable. Request a new appointment email if the code expired." };
  }
}
export async function resendJobsDirectorMobileCodeAction(_state: JobsDirectorActivationState, form: FormData): Promise<JobsDirectorActivationState> {
  await requestPortal("jobs", true);
  try {
    const result = await niceJobsDirectorInvite.resendPhone({ challengeId: String(form.get("challengeId") ?? "") });
    return { phoneChallengeId: result.challengeId, emailVerified: true, message: "A new mobile code was sent." };
  } catch (error) {
    if (error instanceof AccessError || error instanceof RateLimitError) return { emailVerified: true, error: error.message };
    if (error instanceof JobsSmsUnavailable) return { emailVerified: true, phoneChallengeId: null, error: "We couldn’t deliver a new mobile code. Try again in a few minutes." };
    if (error instanceof ZodError) return { error: "This appointment link is invalid or expired." };
    safeDiagnostic("authentication_failed");
    return { emailVerified: true, error: "Could not send a mobile code. Try again later." };
  }
}
export async function activateJobsDirectorAction(_state: JobsDirectorActivationState, form: FormData): Promise<JobsDirectorActivationState> {
  await requestPortal("jobs", true);
  const emailOnly = form.get("method") === "email";
  try {
    const input = { challengeId: String(form.get("challengeId") ?? ""), code: String(form.get("code") ?? ""), pin: String(form.get("pin") ?? ""), confirmPin: String(form.get("confirmPin") ?? "") };
    if (emailOnly) await niceJobsDirectorInvite.activateWithEmail(input);
    else await niceJobsDirectorInvite.activate(input);
    return { message: emailOnly ? "Your Nice Jobs administrator access is active. Sign in with your mobile number and PIN." : "Your NICEJOBS Director access is active. Sign in with your mobile number and PIN." };
  } catch (error) {
    if (error instanceof AccessError || error instanceof RateLimitError) return { emailVerified: true, error: error.message };
    if (error instanceof ZodError) return { error: `Enter the six-digit ${emailOnly ? "email" : "mobile"} code and a matching six-digit PIN.` };
    safeDiagnostic("authentication_failed");
    return { emailVerified: true, error: "Activation is unavailable. Your account remains inactive." };
  }
}
