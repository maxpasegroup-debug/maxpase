"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { submitPinLogin, submitPinRegistration, finishRegistration, submitEmailVerification, type PortalLoginState } from "@server/view-actions/ssr-function";

type State = PortalLoginState & { navigating?: boolean };
type AccountAction = (state: State, form: FormData) => Promise<State>;
type AccountSubmission = typeof submitPinLogin;

async function postAccountForm(send: AccountSubmission, _state: State, form: FormData): Promise<State> {
  try {
    const { state, destination } = await send(form);
    if (!destination && state) return state;
    if (typeof destination !== "string") throw new Error();
    const next = new URL(destination, window.location.origin);
    if (next.origin !== window.location.origin) throw new Error();
    // The browser has received Set-Cookie before it requests the protected page.
    window.location.replace(next.href);
    return { navigating: true };
  } catch {
    return { error: "Refresh this page and try again." };
  }
}

export const signInWithPin = postAccountForm.bind(null, submitPinLogin);
export const registerWithPin = postAccountForm.bind(null, submitPinRegistration);
export const verifyRegistrationEmail = postAccountForm.bind(null, submitEmailVerification);
export const finishPinSetup = postAccountForm.bind(null, finishRegistration);

export function useAccountForm(command: AccountAction) {
  const [result, action, submitting] = useActionState(command, {});
  const [dismissedStep, setDismissedStep] = useState<State | null>(null);
  const state: State = result === dismissedStep ? {} : result;
  const pending = submitting || Boolean(state.navigating);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }
  function restart() {
    if (!pending) setDismissedStep(result);
  }
  return { state, action, pending, submit, restart };
}
