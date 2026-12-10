"use server";
import { submitForm } from "./submit-form";

export type TrainingSessionFormState = { message?: string; error?: string };
export async function saveTrainingSession(_state: TrainingSessionFormState, form: FormData): Promise<TrainingSessionFormState> {
  return submitForm("training/session", form);
}
