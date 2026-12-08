"use client";
import { useActionState, type ReactNode } from "react";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { updateRegistration } from "@server/view-actions/ssr-function";
import styles from "./registration.module.css";

export function RegistrationAction({ action, revision, fields, label, children }: {
  action: "review" | "accept-document" | "accept" | "decide" | "retry-email" | "resend-email" | "policy" | "rerun"; revision: number; fields?: Record<string, string>; label: ReactNode; children?: ReactNode
}) {
  const [state, submit, pending] = useActionState(updateRegistration, {});
  return <Form action={submit} className={styles.form} aria-busy={pending}>
    <HiddenField name="action" value={action}/><HiddenField name="revision" value={String(revision)}/>
    {Object.entries(fields ?? {}).map(([key, value]) => <HiddenField key={key} name={key} value={value}/>)}
    <fieldset disabled={pending} className={styles.fields}>{children}</fieldset>
    <SubmitButton color="primary" pending={pending} pendingLabel={action === "retry-email" ? "Retrying…" : "Saving…"}>{label}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    {state.message && <Feedback tone="success">{state.message}</Feedback>}
  </Form>;
}
