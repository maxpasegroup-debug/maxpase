"use server";
import type * as Controller from "@server/controllers/forms/initial-earning-plan";
import { submitForm } from "./submit-form";

export async function completeInitialEarningPlanAction(form: FormData): ReturnType<typeof Controller.completeInitialEarningPlanAction> {
  return submitForm("initial-earning-plan/complete-initial-earning-plan", form);
}
