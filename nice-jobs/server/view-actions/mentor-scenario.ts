"use server";
import { submitForm } from "./submit-form";
export async function saveMentorScenario(_state: {message?:string;error?:string}, form: FormData): Promise<{message?:string;error?:string}> {
  return submitForm("portal-setting/mentor-scenario", form);
}
