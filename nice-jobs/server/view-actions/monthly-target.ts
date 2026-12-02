"use server";
import type * as Controller from "@server/controllers/forms/monthly-target";
import { submitForm } from "./submit-form";
export type { MonthlyTargetActionState } from "@server/controllers/forms/monthly-target";

export async function saveMonthlyEarningTargetAction(...args: Parameters<typeof Controller.saveMonthlyEarningTargetAction>): ReturnType<typeof Controller.saveMonthlyEarningTargetAction> {
  return submitForm("monthly-target/save-monthly-earning-target", args[1]);
}
