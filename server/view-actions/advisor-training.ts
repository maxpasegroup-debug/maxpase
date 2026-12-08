"use server";
import { submitForm } from "./submit-form";

export type TrainingFormState = { message?: string; error?: string };
export async function saveAdvisorTraining(_state: TrainingFormState, form: FormData): Promise<TrainingFormState> {
  return submitForm("training/advisor-lesson", form);
}
