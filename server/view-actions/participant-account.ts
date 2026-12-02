"use server";
import { submitForm } from "./submit-form";
export async function saveParticipantAccount(
  _previous: { message?: string; error?: string },
  form: FormData,
): Promise<{ message?: string; error?: string }> {
  return submitForm("dashboard/participant-account", form);
}
