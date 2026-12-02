"use server";
import type * as Controller from "@server/controllers/forms/application";
import { submitForm } from "./submit-form";
export type { ApplicationActionState } from "@server/controllers/forms/application";

export async function applicationAction(...args: Parameters<typeof Controller.applicationAction>): ReturnType<typeof Controller.applicationAction> {
  return submitForm("application/application", args[1]);
}
