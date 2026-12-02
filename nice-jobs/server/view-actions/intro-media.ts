"use server";
import { updateTag } from "next/cache";
import { introCatalogTag } from "@server/services/nicejobs/public-catalog";
import type * as Controller from "@server/controllers/forms/intro-media";
import { submitForm } from "./submit-form";
export type { IntroMediaState } from "@server/controllers/forms/intro-media";

export async function manageNiceJobsIntroMedia(...args: Parameters<typeof Controller.manageNiceJobsIntroMedia>): ReturnType<typeof Controller.manageNiceJobsIntroMedia> {
  const result = await submitForm<Controller.IntroMediaState>("intro-media/manage-nice-jobs-intro-media", args[1]);
  if (result.message) updateTag(introCatalogTag);
  return result;
}
