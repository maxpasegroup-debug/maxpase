"use server";
import type { RegistrationResult } from "@server/controllers/forms/registration";
import { submitForm } from "./submit-form";

export async function updateRegistration(_state: RegistrationResult, form: FormData): Promise<RegistrationResult> {
  return submitForm("registration/update", form);
}
