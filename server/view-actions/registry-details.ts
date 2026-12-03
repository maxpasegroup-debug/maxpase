"use server";

import { submitForm } from "./submit-form";

type RegistryActionState = { message?: string; error?: string; stale?: boolean };

export async function updateRegistryDetails(_previous: RegistryActionState, form: FormData): Promise<RegistryActionState> {
  return submitForm("registry/update-details", form);
}

export async function saveVacancyCount(_previous: RegistryActionState, form: FormData): Promise<RegistryActionState> {
  return submitForm("registry/programme-vacancies", form);
}
