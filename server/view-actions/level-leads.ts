"use server";
import { submitForm } from "./submit-form";

export type LevelLeadResult = { message?: string; error?: string };
export async function saveLevelLead(_state: LevelLeadResult, form: FormData): Promise<LevelLeadResult> {
  return submitForm("level-leads", form);
}
