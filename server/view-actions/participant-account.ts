"use server";
import { submitForm } from "./submit-form";
export async function saveParticipantAccount(
  _previous: { message?: string; error?: string },
  form: FormData,
): Promise<{ message?: string; error?: string }> {
  return submitForm("dashboard/participant-account", form);
}

type PayoutDetailsState = { message?: string; error?: string; stale?: boolean };

export async function saveParticipantPayoutDetails(
  _previous: PayoutDetailsState,
  form: FormData,
): Promise<PayoutDetailsState> {
  return submitForm("dashboard/participant-payout-details", form);
}
