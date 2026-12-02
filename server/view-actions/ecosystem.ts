"use server";
import type * as Controller from "@server/controllers/forms/ecosystem";
import { submitForm } from "./submit-form";

export async function completeOpportunityEcosystemAction(form: FormData): ReturnType<typeof Controller.completeOpportunityEcosystemAction> {
  return submitForm("ecosystem/complete-opportunity-ecosystem", form);
}
