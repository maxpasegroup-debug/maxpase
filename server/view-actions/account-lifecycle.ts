"use server";
import { submitForm } from "./submit-form";

export async function updateAccountLifecycle(_state: { message?: string; error?: string }, form: FormData): Promise<{ message?: string; error?: string }> {
  return submitForm("accounts/lifecycle", form);
}
