import { registrationService } from "@server/services/nicejobs/registration";
import { redirect } from "@server/http/context";
import { authenticationService } from "@server/services/auth/service";
import { config } from "@server/config";
import { requestPortal } from "@server/services/portals/request";
import { JobsAccountRestricted } from "@server/services/auth/jobs-account-status";
import { getRegistrationIdentity, requestJobsWorkspace, setPortalCookie, revokePortalSession } from "@server/services/portals/session";
import { RateLimitError } from "@server/services/security/rate-limit";
import { failureReason, safeDiagnostic } from "@server/services/security/diagnostics";
import { applicantAccess, ApplicantContactConflict } from "@server/services/nicejobs/applicant-access";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { AccessError } from "@server/services/authorization/engine";
import { ZodError } from "zod";
import { developmentPinSignup } from "@server/services/auth/development-signup";
import { jobsEmailAuth } from "@server/services/auth/jobs-email-auth";
import { EmailAuthUnavailable } from "@server/services/auth/resend-otp";
import { prisma } from "@server/models/db";
import { jobsPinActivation, jobsRegistrationPin } from "@server/services/auth/jobs-pin-activation";
import { assertJobsPinReady } from "@server/services/auth/jobs-pin";
import { jobsPhoneInput, jobsPinInput } from "@server/services/auth/jobs-phone";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { clearJobsRegistrationProof, hasJobsRegistrationProof, setJobsRegistrationProof } from "@server/services/auth/jobs-registration-proof";
import { clearJobsIntroCompletion, readJobsIntroCompletion } from "@server/services/auth/jobs-intro-proof";

export type PortalLoginState = { error?: string; contactConflict?: boolean; challengeId?: string; message?: string; complete?: boolean; pendingVerification?: boolean; deliveryPending?: boolean };
export async function jobsPhoneSignupAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  const { site, paths } = await requestPortal("jobs", true);
  const introduction = await readJobsIntroCompletion();
  if (!introduction) redirect(paths.signup + "/introduction");
  const local = developmentPinSignup();
  let registeredUserId: string | undefined;
  let destination = paths.login;
  try {
    if (!local) jobsEmailAuth.ready();
    assertJobsPinReady();
    const contact = { country: form.get("country"), nationalNumber: form.get("nationalNumber") };
    if (local && (!form.get("pin") || form.get("acceptLegal") !== "on")) {
      return { error: "Choose a six-digit PIN and accept the terms to finish signup." };
    }
    const registered = await applicantAccess.register({
      ...contact, displayName: form.get("displayName"), email: form.get("email"), acknowledge: form.get("acknowledge") === "on",
      ...(local ? { pin: form.get("pin"), confirmPin: form.get("confirmPin") } : {})
    }, local, introduction).then(result => ({ userId: result.userId, created: true }), (error: unknown) => {
      if (local && error instanceof ApplicantContactConflict && error.matchingUserId) {
        return { userId: error.matchingUserId, created: false };
      }
      throw error;
    });
    if (registered.created) registeredUserId = registered.userId;
    if (local) {
      const session = await authenticationService.loginJobsPin({ ...contact, pin: form.get("pin") }, config.AUTH_SECRET);
      if (!session || session.session.userId !== registered.userId) {
        if (!registered.created) throw new ApplicantContactConflict();
        return { error: "Your account was created. Sign in with your mobile number and PIN." };
      }
      if (session.jobsWorkspace === "admin") {
        await authenticationService.revoke(session.token, config.AUTH_SECRET, site.id);
        throw new ApplicantContactConflict();
      }
      await setPortalCookie(site, session.token, session.session.expiresAt);
      await clearJobsIntroCompletion();
      destination = registered.created ? paths.signup + "/about-you" : paths.gateway;
    } else {
      const result = await jobsEmailAuth.beginRegistration(registered.userId);
      await clearJobsIntroCompletion();
      await setJobsRegistrationProof(result.challengeId);
      return { ...result, pendingVerification: true, message: "Check your email for a verification link and six-digit code. Both expire in 10 minutes." };
    }
  } catch (error) {
    if (registeredUserId && local) return { error: "Your account was created. Sign in with your mobile number and PIN." };
    if (registeredUserId) {
      await clearJobsIntroCompletion();
      let challengeId: string | undefined;
      try { challengeId = (await prisma.emailAuthChallenge.findFirst({ where: { userId: registeredUserId, purpose: "REGISTER" }, orderBy: { createdAt: "desc" }, select: { id: true } }))?.id; }
      catch { safeDiagnostic("operation_failed"); }
      if (challengeId) await setJobsRegistrationProof(challengeId);
      return { pendingVerification: true, challengeId, error: "Your account is ready to verify. We couldn’t send your code. Please request a new one in a few minutes." };
    }
    if (error instanceof ApplicantContactConflict) return { error: error.message, contactConflict: true };
    if (error instanceof RateLimitError || error instanceof NiceJobsError) return { error: error.message };
    if (error instanceof ZodError) return { error: "Check your name, country, phone and email." };
    if (error instanceof EmailAuthUnavailable) return { error: "We can’t send email codes right now. No account was created. Please try again later." };
    const reason = failureReason(error, "registration");
    safeDiagnostic("operation_failed", undefined, { stage: "registration", reason });
    return { error: "We couldn’t finish setting up your account. Please try again in a few minutes." };
  }
  redirect(destination);
}
export async function jobsChangeRecoveryEmailAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  await requestPortal("jobs", true);
  try {
    if (!await hasJobsRegistrationProof(String(form.get("challengeId") ?? ""))) return { error: "Email change is unavailable. Start a new verification request or contact support." };
    const result = await jobsEmailAuth.changeRegistrationEmail({ challengeId: form.get("challengeId"), email: form.get("email") });
    if ("deliveryPending" in result) return { deliveryPending: true, error: "We updated your recovery email. Please request a new code in a few minutes." };
    await setJobsRegistrationProof(result.challengeId);
    return { ...result, message: "If these details match an unverified account, a code will arrive at the updated email." };
  } catch (error) {
    if (error instanceof RateLimitError) return { error: error.message };
    if (!(error instanceof ZodError || error instanceof EmailAuthUnavailable)) safeDiagnostic("operation_failed");
    return { error: "Could not update or send a code. Check your details and try again later." };
  }
}
export async function jobsPhoneLoginAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  const { site, paths } = await requestPortal("jobs", true);
  const contact = { country: form.get("country"), nationalNumber: form.get("nationalNumber") };
  const pin = form.get("pin");
  let destination = paths.gateway;
  try {
    const result = await authenticationService.loginJobsPin({ ...contact, pin }, config.AUTH_SECRET);
    if (!result) {
      if (!jobsPhoneInput.safeParse(contact).success) return { error: "Select your country and enter a valid mobile number for that country." };
      if (!jobsPinInput.safeParse(pin).success) return { error: "Enter your six-digit PIN." };
      return { error: "The mobile number and PIN don’t match. Check both and try again." };
    }
    if (await requestJobsWorkspace() === "admin" && result.jobsWorkspace !== "admin") {
      await authenticationService.revoke(result.token, config.AUTH_SECRET, site.id);
      return { error: "Use your administrator account to sign in here." };
    }
    await setPortalCookie(site, result.token, result.session.expiresAt, result.jobsWorkspace);
    if (result.jobsWorkspace === "admin") destination = paths.admin;
    else {
      const proof = await readJobsIntroCompletion();
      if (proof) {
        try { await registrationService.begin(result.session.userId, proof); }
        catch (error) { if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error; }
        await clearJobsIntroCompletion();
      }
    }
  } catch (error) {
    if (error instanceof JobsAccountRestricted || error instanceof RateLimitError) return { error: error.message };
    const reason = failureReason(error, "authentication");
    safeDiagnostic("authentication_failed", undefined, { stage: "authentication", reason });
    return { error: "We couldn’t sign you in. Please try again in a few minutes." };
  }
  redirect(destination);
}
export async function jobsVerifyEmailAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  const { site, paths } = await requestPortal("jobs", true);
  try {
    const proof = form.has("token") ? { token: form.get("token") } : form.get("challengeId")
      ? { challengeId: form.get("challengeId"), code: form.get("code") }
      : { email: form.get("email"), code: form.get("code") };
    const result = await jobsEmailAuth.completeRegistration(proof, config.AUTH_SECRET);
    if (result.jobsWorkspace === "admin") {
      await authenticationService.revoke(result.token, config.AUTH_SECRET, site.id);
      return { error: "Sign in to the admin console with your administrator account." };
    }
    await setPortalCookie(site, result.token, result.session.expiresAt);
    await clearJobsRegistrationProof();
    await clearJobsIntroCompletion();
  } catch (error) {
    if (!(error instanceof RateLimitError || error instanceof ZodError)) safeDiagnostic("authentication_failed");
    return { error: error instanceof RateLimitError ? error.message : form.has("token")
      ? "This verification link is invalid, expired, or already used. Sign in if you finished setup, or request a new email."
      : "Invalid or expired code. Request a new code if needed." };
  }
  redirect(`${paths.signup}/setup-pin`);
}
export async function jobsResendVerificationAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  await requestPortal("jobs", true);
  try {
    const result = await jobsEmailAuth.resendRegistration({ country: form.get("country"), nationalNumber: form.get("nationalNumber"), email: form.get("email") || undefined, pin: form.get("pin") || undefined });
    return { ...result, message: "If this account still needs verification, a code will arrive at its registered email." };
  } catch (error) {
    if (error instanceof RateLimitError) return { error: error.message };
    if (!(error instanceof ZodError)) safeDiagnostic("operation_failed");
    return { error: "Could not request a code. Check your details or try again later." };
  }
}
export async function jobsFinishSignupAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  const { site, paths } = await requestPortal("jobs", true);
  const session = (await getRegistrationIdentity(site, true))?.session;
  if (!session?.needsJobsPinActivation) return { error: "Verify your email again to finish setting up your account." };
  let phone: string;
  try {
    phone = await jobsRegistrationPin(session.userId, session.sessionId, { pin: form.get("pin"), confirmPin: form.get("confirmPin"), acceptLegal: form.get("acceptLegal") === "on" });
  } catch (error) {
    if (!(error instanceof ZodError)) safeDiagnostic("operation_failed");
    return { error: "Create matching six-digit PINs and accept the Terms & Conditions and Privacy Policy to finish registration." };
  }
  const parsed = parsePhoneNumberFromString(phone);
  if (!parsed?.country) redirect(paths.login);
  let signedIn = false;
  try {
    const result = await authenticationService.loginJobsPin({ country: parsed.country, nationalNumber: parsed.nationalNumber, pin: form.get("pin") }, config.AUTH_SECRET);
    if (result?.jobsWorkspace === "admin") await authenticationService.revoke(result.token, config.AUTH_SECRET, site.id);
    else if (result) { await setPortalCookie(site, result.token, result.session.expiresAt); signedIn = true; }
  } catch (error) {
    if (!(error instanceof RateLimitError)) safeDiagnostic("authentication_failed");
  }
  if (!signedIn) redirect(paths.login);
  redirect(paths.gateway);
}
export async function jobsActivatePinAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  const { site, paths } = await requestPortal("jobs", true);
  const session = (await getRegistrationIdentity(site, true))?.session;
  if (!session) return { error: "Sign in with your existing account and email code first." };
  try {
    await jobsPinActivation(session.userId, session.sessionId, { country: form.get("country"), nationalNumber: form.get("nationalNumber"), pin: form.get("pin"), confirmPin: form.get("confirmPin") });
  } catch (error) {
    if (!(error instanceof ZodError)) safeDiagnostic("operation_failed");
    return { error: "Could not activate your PIN. Check the phone number and use a fresh sign-in code." };
  }
  await revokePortalSession(site);
  redirect(paths.login);
}
export async function jobsPinResetAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  await requestPortal("jobs", true);
  try {
    if (form.get("step") !== "VERIFY") {
      const result = await jobsEmailAuth.beginPinReset({ email: form.get("email") });
      return { ...result, message: "If the account is eligible, a code will arrive at its registered email. It expires in 10 minutes." };
    }
    await jobsEmailAuth.completePinReset({ challengeId: form.get("challengeId"), code: form.get("code"), pin: form.get("pin"), confirmPin: form.get("confirmPin") });
    return { complete: true, message: "PIN changed. Existing sessions have been signed out. Sign in with your new PIN." };
  } catch (error) {
    if (error instanceof RateLimitError) return { error: error.message };
    if (error instanceof ZodError && form.get("step") !== "VERIFY") return { error: "Enter a valid registered email address." };
    if (!(error instanceof ZodError)) safeDiagnostic("operation_failed");
    if (form.get("step") !== "VERIFY") return { error: "We couldn’t send your recovery code. Please try again in a few minutes." };
    return { challengeId: String(form.get("challengeId") ?? ""), error: error instanceof AccessError || error instanceof ZodError
      ? "Check your email code and make sure your new PINs match. If the code has expired, request a new one."
      : "We couldn’t reset your PIN. Please try again in a few minutes." };
  }
}
export async function jobsEmailLoginAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  const { site, paths } = await requestPortal("jobs", true);
  let destination: string;
  try {
    if (form.get("step") !== "VERIFY") {
      const result = await jobsEmailAuth.beginLogin({ email: form.get("email"), password: form.get("password") });
      return { ...result, message: "If the credentials and gateway access are valid, a code will arrive by email. It expires in 10 minutes." };
    }
    const result = await jobsEmailAuth.completeLogin({ challengeId: form.get("challengeId"), code: form.get("code") }, config.AUTH_SECRET);
    if (await requestJobsWorkspace() === "admin" && result.jobsWorkspace !== "admin") {
      await authenticationService.revoke(result.token, config.AUTH_SECRET, site.id);
      return { error: "Use your administrator account to sign in here." };
    }
    await setPortalCookie(site, result.token, result.session.expiresAt, result.jobsWorkspace);
    if (result.jobsWorkspace === "admin") destination = paths.admin;
    else {
      const legacy = await prisma.user.findUnique({ where: { id: result.session.userId }, select: { jobsPinHash: true, person: { select: { metadata: true } } } });
      const versionId = form.get("versionId");
      if (!legacy?.jobsPinHash && JSON.parse(legacy?.person?.metadata ?? "{}").identitySource === "SELF_REGISTRATION") destination = paths.login.replace(/\/login$/, "/activate-pin");
      else destination = typeof versionId === "string" && /^[a-zA-Z0-9_-]{1,200}$/.test(versionId) ? `${paths.gateway}?view=opportunities&versionId=${encodeURIComponent(versionId)}` : paths.gateway;
    }
  } catch (error) {
    if (error instanceof EmailAuthUnavailable) return { error: error.message };
    if (!(error instanceof RateLimitError || error instanceof ZodError)) safeDiagnostic("authentication_failed");
    const challengeId = String(form.get("challengeId") ?? "");
    return { ...( /^[a-f0-9-]{36}$/.test(challengeId) ? { challengeId } : {}), error: error instanceof RateLimitError ? error.message : "Could not sign in. Check your details or request a new code; email delivery may be unavailable." };
  }
  redirect(destination);
}
export async function jobsPasswordResetAction(_state: PortalLoginState, form: FormData): Promise<PortalLoginState> {
  await requestPortal("jobs", true);
  try {
    if (form.get("step") !== "VERIFY") {
      const result = await jobsEmailAuth.beginReset({ email: form.get("email") });
      return { ...result, message: "If this email has an eligible Nice Jobs account, a reset code will arrive. It expires in 10 minutes." };
    }
    await jobsEmailAuth.completeReset({ challengeId: form.get("challengeId"), code: form.get("code"), password: form.get("password"), confirmPassword: form.get("confirmPassword") });
    return { complete: true, message: "Password changed. Existing sessions have been signed out. Sign in with your new password and a new email code." };
  } catch (error) {
    if (error instanceof EmailAuthUnavailable) return { error: error.message };
    if (!(error instanceof RateLimitError || error instanceof ZodError)) safeDiagnostic("authentication_failed");
    const challengeId = String(form.get("challengeId") ?? "");
    return { ...( /^[a-f0-9-]{36}$/.test(challengeId) ? { challengeId } : {}), error: error instanceof RateLimitError ? error.message : "Could not reset your password. Use a valid unexpired code and matching passwords of at least 12 characters, or request a new code." };
  }
}
export async function portalLogoutAction(form: FormData) {
  const { site, paths } = await requestPortal(String(form.get("site") ?? ""), true);
  const workspace = await requestJobsWorkspace();
  await revokePortalSession(site, workspace);
  redirect(workspace === "admin" ? paths.admin : paths.login);
}
