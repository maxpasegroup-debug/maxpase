"use server";
import type * as Controller from "@server/controllers/forms/portal-setting";
import { submitForm } from "./submit-form";
export type { IntroVideoActionState } from "@server/controllers/forms/portal-setting";

export async function publishNiceJobsIntroVideo(...args: Parameters<typeof Controller.publishNiceJobsIntroVideo>): ReturnType<typeof Controller.publishNiceJobsIntroVideo> {
  return submitForm("portal-setting/publish-nice-jobs-intro-video", args[1]);
}

export async function publishFutureChapters(...args: Parameters<typeof Controller.publishFutureChapters>): ReturnType<typeof Controller.publishFutureChapters> {
  return submitForm("portal-setting/publish-future-chapters", args[1]);
}
