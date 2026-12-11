"use client";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { updateAccountLifecycle } from "@server/view-actions/ssr-function";
import { accountActions, type AccountAction } from "@client/lib/nicejobs-account-status";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Checkbox } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { SubmitButton } from "@client/components/ui/submit-button";

const confirmation = {
  DEACTIVATE: "End all sessions and block sign-in until this account is reactivated.",
  REACTIVATE: "Allow this user to sign in again with their existing access.",
  DELETE: "Permanently close this account and end its sessions. The user can register again as a new participant with the same email and mobile number. Linked records and access history stay with the closed account.",
};

export function AccountLifecycleForm({ directory, targetId, expected, operation }: {
  directory: "participant" | "staff"; targetId: string; expected: string; operation: AccountAction;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous: { message?: string; error?: string }, form: FormData) => {
    const result = await updateAccountLifecycle(previous, form);
    if (result.message) router.refresh();
    return result;
  }, {});
  const label = accountActions[operation].label;
  return <NativeDisclosure title={label}><Form action={action} className="nj-form">
    <HiddenField name="realm" value="jobs"/><HiddenField name="directory" value={directory}/>
    <HiddenField name="targetId" value={targetId}/><HiddenField name="expected" value={expected}/><HiddenField name="operation" value={operation}/>
    <TextField name="reason" label="Reason for this change" minLength={5} maxLength={400} isRequired/>
    <Checkbox name="confirmed" value="on" isRequired>{confirmation[operation]}</Checkbox>
    <SubmitButton color={operation === "DELETE" ? "danger" : "primary"} pending={pending} pendingLabel="Saving…">{label}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.message && <Feedback tone="success">{state.message}</Feedback>}
  </Form></NativeDisclosure>;
}
