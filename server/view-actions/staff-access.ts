"use server";
import { submitForm } from "./submit-form";
export async function updateStaffAccess(_state: {message?:string;error?:string}, form: FormData): Promise<{message?:string;error?:string}> {
  return submitForm("staff/access", form);
}
