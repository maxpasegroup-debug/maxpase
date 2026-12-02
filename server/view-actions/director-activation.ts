"use server";
import type * as Controller from "@server/controllers/forms/director-activation";
import { submitForm } from "./submit-form";
export type { JobsDirectorActivationState } from "@server/controllers/forms/director-activation";

export async function verifyJobsDirectorEmailAction(...args: Parameters<typeof Controller.verifyJobsDirectorEmailAction>): ReturnType<typeof Controller.verifyJobsDirectorEmailAction> {
  return submitForm("director-activation/verify-jobs-director-email", args[1]);
}

export async function resendJobsDirectorMobileCodeAction(...args: Parameters<typeof Controller.resendJobsDirectorMobileCodeAction>): ReturnType<typeof Controller.resendJobsDirectorMobileCodeAction> {
  return submitForm("director-activation/resend-jobs-director-mobile-code", args[1]);
}

export async function activateJobsDirectorAction(...args: Parameters<typeof Controller.activateJobsDirectorAction>): ReturnType<typeof Controller.activateJobsDirectorAction> {
  return submitForm("director-activation/activate-jobs-director", args[1]);
}
