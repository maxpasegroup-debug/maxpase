"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox } from "@client/components/ui/primitives";
import { useActionState, useRef } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
export type EmployeeField = { name: string; label: string; type?: "text" | "textarea" | "date" | "datetime-local" | "checkbox" | "select"; required?: boolean; value?: string; choices?: { id: string; name: string }[] };
export function EmployeeCommand({ realm, command, label, fields = [] }: { realm: string; command: Record<string, unknown>; label: string; fields?: EmployeeField[] }) {
  return <EmployeeCommandForm key={String(command.idempotencyKey)} realm={realm} command={command} label={label} fields={fields} />;
}
function EmployeeCommandForm({ realm, command, label, fields }: { realm: string; command: Record<string, unknown>; label: string; fields: EmployeeField[] }) {
  const router = useRouter();
  const saved = useRef(false);
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, form: FormData) => {
    saved.current = false;
    const data: Record<string, unknown> = { ...command, confirmed: form.get("confirmed") === "on" };
    for (const field of fields) {
      const value = form.get(field.name);
      if (field.type === "checkbox") data[field.name] = value === "on";
      else if (value) { if (field.name === "evidence") data.evidence = { text: value }; else data[field.name] = field.type === "datetime-local" ? new Date(String(value) + "Z").toISOString() : value; }
    }
    form.set("operation", "EMPLOYEE"); form.set("command", JSON.stringify(data));
    const result = await applicationAction(s, form);
    saved.current = Boolean(result.success);
    if (result.success) router.refresh();
    return result;
  }, {});
  return <div onResetCapture={event => {
    // React resets action forms after a returned validation error as well as a successful save.
    if (!saved.current) { event.preventDefault(); event.stopPropagation(); }
  }}><Form action={action} aria-busy={pending} className="nj-form"><HiddenField name="realm" value={realm} />
    {fields.map(f => <div key={f.name} className="nj-field">{f.type === "checkbox" ? <Checkbox name={f.name} value="on" defaultSelected={f.value === "on"}>{f.label}</Checkbox> : f.type === "textarea" ? <TextAreaField aria-label={f.label} name={f.name} isRequired={f.required} maxLength={f.name === "reason" || f.name === "correctionReason" ? 1000 : 4000} defaultValue={f.value} label={f.label} /> : f.type === "select" ? <ChoiceField aria-label={f.label} name={f.name} required={f.required} defaultValue={f.value ?? ""} label={f.label}
      options={[{ value: "", label: "Select" }, ...(f.choices?.map(c => ({ value: c.id, label: c.name })) ?? [])]} /> : <TextField aria-label={f.label} name={f.name} type={f.type ?? "text"} isRequired={f.required} maxLength={200} defaultValue={f.value} label={f.label} />}</div>)}
    <Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Confirm {label.toLowerCase()}</Checkbox>
    <SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>{label}</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </Form></div>;
}
