"use server";
import type * as Controller from "@server/controllers/forms/dashboard";
import { submitForm } from "./submit-form";

export async function dashboardNotificationAction(...args: Parameters<typeof Controller.dashboardNotificationAction>): ReturnType<typeof Controller.dashboardNotificationAction> {
  return submitForm("dashboard/dashboard-notification", args[1]);
}
