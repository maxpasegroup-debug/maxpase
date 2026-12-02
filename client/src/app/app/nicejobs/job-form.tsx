"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Feedback } from "@client/components/ui/feedback";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { useActionState } from "react";
import { Save, Check, Plus, Pause, Archive, Copy } from "lucide-react";
import { niceJobsAction } from "@server/view-actions/ssr-function";
export function JobForm({ children, realm, operation, id, revision, label = "Save", confirm = false }: { children?: React.ReactNode; realm: string; operation: string; id?: string; revision?: number; label?: string; confirm?: boolean }) {
  const [state, action, pending] = useActionState(niceJobsAction, {});
  const Icon = operation === "create" || operation === "seed" ? Plus : operation === "version" ? Copy : label === "Publish" ? Check : label === "Pause" ? Pause : label === "Archive" ? Archive : Save;
  return <ConfirmationForm action={action} className="nj-form" prompt={confirm ? label + "? This records a controlled business change." : undefined}>
    <HiddenField name="realm" value={realm} /><HiddenField name="operation" value={operation} />{id && <HiddenField name="id" value={id} />}{revision !== undefined && <HiddenField name="revision" value={revision} />}
    {children}<SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." startContent={<Icon size={16} aria-hidden="true" />}>{label}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </ConfirmationForm>;
}
