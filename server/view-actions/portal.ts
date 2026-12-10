"use server";
import { redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import type * as Controller from "@server/controllers/forms/portal";
import { sendForm, submitForm } from "./submit-form";
export type { PortalLoginState } from "@server/controllers/forms/portal";

export async function jobsPhoneSignupAction(...args: Parameters<typeof Controller.jobsPhoneSignupAction>): ReturnType<typeof Controller.jobsPhoneSignupAction> {
  const state = await submitForm<Controller.PortalLoginState>("portal/jobs-phone-signup", args[1]);
  if (state.pendingVerification) {
    const { paths } = await requestPortal("jobs");
    const verifyEmail = paths.login.replace(/\/login$/, "/verify-email");
    redirect(state.error ? verifyEmail + "?delivery=retry" : verifyEmail);
  }
  return state;
}

export async function jobsChangeRecoveryEmailAction(...args: Parameters<typeof Controller.jobsChangeRecoveryEmailAction>): ReturnType<typeof Controller.jobsChangeRecoveryEmailAction> {
  return submitForm("portal/jobs-change-recovery-email", args[1]);
}

export async function jobsPhoneLoginAction(...args: Parameters<typeof Controller.jobsPhoneLoginAction>): ReturnType<typeof Controller.jobsPhoneLoginAction> {
  return submitForm("portal/jobs-phone-login", args[1]);
}

export async function submitEmailVerification(form: FormData) {
  return sendForm<Controller.PortalLoginState>("portal/jobs-verify-email", form);
}

export async function jobsResendVerificationAction(...args: Parameters<typeof Controller.jobsResendVerificationAction>): ReturnType<typeof Controller.jobsResendVerificationAction> {
  return submitForm("portal/jobs-resend-verification", args[1]);
}

export async function jobsFinishSignupAction(...args: Parameters<typeof Controller.jobsFinishSignupAction>): ReturnType<typeof Controller.jobsFinishSignupAction> {
  return submitForm("portal/jobs-finish-signup", args[1]);
}

export async function jobsActivatePinAction(...args: Parameters<typeof Controller.jobsActivatePinAction>): ReturnType<typeof Controller.jobsActivatePinAction> {
  return submitForm("portal/jobs-activate-pin", args[1]);
}

export async function jobsPinResetAction(...args: Parameters<typeof Controller.jobsPinResetAction>): ReturnType<typeof Controller.jobsPinResetAction> {
  return submitForm("portal/jobs-pin-reset", args[1]);
}

export async function jobsEmailLoginAction(...args: Parameters<typeof Controller.jobsEmailLoginAction>): ReturnType<typeof Controller.jobsEmailLoginAction> {
  return submitForm("portal/jobs-email-login", args[1]);
}

export async function jobsPasswordResetAction(...args: Parameters<typeof Controller.jobsPasswordResetAction>): ReturnType<typeof Controller.jobsPasswordResetAction> {
  return submitForm("portal/jobs-password-reset", args[1]);
}

export async function portalLogoutAction(...args: Parameters<typeof Controller.portalLogoutAction>): ReturnType<typeof Controller.portalLogoutAction> {
  return submitForm("portal/portal-logout", args[0]);
}

export async function submitPinLogin(form: FormData) {
  return sendForm<Controller.PortalLoginState>("portal/jobs-phone-login", form);
}
export async function submitPinRegistration(form: FormData) {
  return sendForm<Controller.PortalLoginState>("portal/jobs-phone-signup", form);
}
export async function finishRegistration(form: FormData) {
  return sendForm<Controller.PortalLoginState>("portal/jobs-finish-signup", form);
}
