"use client";
import { useActionState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { saveParticipantAccount } from "@server/view-actions/ssr-function";

export function ParticipantAccountForm({
  realm,
  type,
  children,
  label,
}: {
  realm: string;
  type: "profile" | "language" | "request" | "resolve" | "route" | "pin" | "reassign" | "escalate";
  children: ReactNode;
  label: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    async (previous: { message?: string; error?: string }, form: FormData) => {
      const result = await saveParticipantAccount(previous, form);
      if (result.message) router.refresh();
      return result;
    },
    {},
  );
  return (
    <Form action={action} className="nj-form">
      <HiddenField name="realm" value={realm} />
      <HiddenField name="type" value={type} />
      {children}
      <SubmitButton color="primary" pending={pending} pendingLabel="Saving…">
        {label}
      </SubmitButton>
      {state.error && <Feedback tone="danger">{state.error}</Feedback>}
      {state.message && <Feedback tone="success">{state.message}</Feedback>}
    </Form>
  );
}
