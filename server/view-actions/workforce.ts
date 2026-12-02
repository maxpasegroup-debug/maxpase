"use server";
import type * as Controller from "@server/controllers/forms/workforce";
import { submitForm } from "./submit-form";
export type { JobActionState } from "@server/controllers/forms/workforce";

export async function niceJobsAction(...args: Parameters<typeof Controller.niceJobsAction>): ReturnType<typeof Controller.niceJobsAction> {
  return submitForm("workforce/nice-jobs", args[1]);
}
