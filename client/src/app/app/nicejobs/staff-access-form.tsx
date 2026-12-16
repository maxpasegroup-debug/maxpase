"use client";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { updateStaffAccess } from "@server/view-actions/ssr-function";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Feedback } from "@client/components/ui/feedback";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Checkbox } from "@client/components/ui/primitives";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";

export function StaffAccessForm({ realm, appointmentId, membershipId, expected, operation, label, roles }: {
  realm: string; expected: string; operation: string; label: string; roles?: {id:string;name:string;key:string;permissions:string[]}[];
} & ({ appointmentId: string; membershipId?: never } | { membershipId: string; appointmentId?: never })) {
  const router=useRouter();
  const [state, action, pending]=useActionState(async (prior:{message?:string;error?:string}, form:FormData) => {
    const result=await updateStaffAccess(prior,form);
    if(result.message) router.refresh();
    return result;
  },{});
  return <NativeDisclosure title={label}><Form action={action} className="nj-form">
    <HiddenField name="realm" value={realm}/><HiddenField name="expected" value={expected}/>
    {membershipId ? <HiddenField name="membershipId" value={membershipId}/> : <HiddenField name="appointmentId" value={appointmentId}/>}
    <HiddenField name="operation" value={operation}/>
    {roles && <ChoiceField label="Role" name="roleId" placeholder="Select role" required options={roles.map(r => ({ value: r.id, label: r.name }))}/>}
    <TextField label="Reason for this change" name="reason" minLength={5} maxLength={400} isRequired/>
    <Checkbox name="confirmed" value="on" isRequired>I confirm this change to staff access.</Checkbox>
    <SubmitButton pending={pending} pendingLabel="Saving…">{label}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.message && <Feedback tone="success">{state.message}</Feedback>}
  </Form></NativeDisclosure>;
}
