"use client";
import { useActionState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { saveMentorScenario } from "@server/view-actions/ssr-function";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import type { MentorOperation } from "@server/services/nicejobs/mentor-control";

export function MentorScenarioForm({ realm, topic, revision, operation, label, children }: {
  realm: string; topic: string; revision: number; operation: MentorOperation; label: string; children?: ReactNode;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous: { message?: string; error?: string }, form: FormData) => {
    const result = await saveMentorScenario(previous, form);
    if (result.message) router.refresh();
    return result;
  }, {});
  return <Form action={action} className="nj-form">
    <HiddenField name="realm" value={realm}/><HiddenField name="topic" value={topic}/><HiddenField name="revision" value={String(revision)}/><HiddenField name="operation" value={operation}/>
    {children}<SubmitButton pending={pending} pendingLabel="Saving…" color="primary">{label}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.message && <Feedback tone="success">{state.message}</Feedback>}
  </Form>;
}
