"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { Feedback } from "@client/components/ui/feedback";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox } from "@client/components/ui/primitives";
import { startTransition, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import type { EmployeeField } from "./employee-form";
export type LeadField = Omit<EmployeeField, "type"> & { type?: EmployeeField["type"] | "multiple" | "keys"; minLength?: number; maxLength?: number; pattern?: string; requiredWhen?: string };
type LeadCommandProps = {
  realm: string; command: Record<string, unknown>; resultHref?: string; label: string; prompt?: string;
  actionType?: "LEAD" | "KNOWLEDGE" | "PERFORMANCE" | "FINANCE" | "GOAL_PLAN"; fields?: LeadField[];
};
export function LeadCommand(props: LeadCommandProps) {
  return <LeadForm key={String(props.command.idempotencyKey)} {...props}/>;
}
function LeadForm({ realm, command, label, resultHref, prompt, actionType = "LEAD", fields = [] }: LeadCommandProps) {
  const CommandForm = prompt ? ConfirmationForm : Form;
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string | string[] | boolean>>(() => Object.fromEntries(fields.map(f => [f.name, f.type === "checkbox" ? false : f.type === "multiple" ? [] : f.value ?? ""])));
  const update = (name: string, value: string | string[] | boolean) => setValues(current => ({ ...current, [name]: value }));
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, form: FormData) => {
    const data = { ...command, confirmed: form.get("confirmed") === "on" } as Record<string, unknown>;
    for (const f of fields) { const v = form.get(f.name); if (f.type === "checkbox") data[f.name] = v === "on"; else if (f.type === "multiple") data[f.name] = form.getAll(f.name); else if (f.type === "keys") data[f.name] = String(v ?? "").split(",").map(k => k.trim()).filter(Boolean); else if (v || (actionType === "LEAD" && command.operation === "EDIT" && f.name === "location" && v === "")) { const value = f.type === "datetime-local" ? new Date(String(v) + "Z").toISOString() : v; if (f.name.startsWith("nextFollowup.")) { const nested = data.nextFollowup as Record<string, unknown> | undefined; data.nextFollowup = { ...nested, [f.name.split(".")[1]]: value }; } else data[f.name] = value; } }
    if (data.nextFollowup && !(data.nextFollowup as Record<string, unknown>).scheduledAt) delete data.nextFollowup;
    if (s.duplicates && form.get("duplicateConfirmed") === "on") data.duplicateDecision = { token: s.duplicates.token, reason: form.get("duplicateReason") };
    form.set("operation", actionType); form.set("command", JSON.stringify(data));
    const result = await applicationAction(s, form); if (result.success && result.reference && resultHref) {
      const destination = new URL(resultHref, window.location.origin);
      destination.searchParams.set("versionId",result.reference);
      router.push(destination.pathname+destination.search);
    } else if (result.success) router.refresh();
    return result;
  }, {});
  const required = (f: LeadField) => f.required || Boolean(f.requiredWhen && values[f.requiredWhen]);
  return <CommandForm {...(prompt && {prompt,confirmLabel:label})} method="post" aria-busy={pending} onSubmit={event => { event.preventDefault(); if (pending || state.success) return; const form = new FormData(event.currentTarget); startTransition(() => action(form)); }} className="nj-form"><HiddenField name="realm" value={realm} />{fields.map(f => <div key={f.name} className="nj-field">{f.type === "textarea" ? <TextAreaField aria-label={f.label} name={f.name} isRequired={required(f)} minLength={f.minLength} maxLength={f.maxLength ?? 4000} value={String(values[f.name])} onChange={e => update(f.name, e.currentTarget.value)} label={f.label} /> : f.type === "select" || f.type === "multiple" ? <ChoiceField aria-label={f.label} name={f.name} required={required(f)} multiple={f.type === "multiple"} value={values[f.name] as string | string[]} label={f.label} onValueChange={(selectedValue, selectedValues) => update(f.name, f.type === "multiple" ? selectedValues : selectedValue)}
      options={[...(f.type !== "multiple" ? [{ value: "", label: "Select" }] : []), ...(f.choices?.map(c => ({ value: c.id, label: c.name })) ?? [])]} /> : f.type === "checkbox" ? <Checkbox value="on" aria-label={f.label} name={f.name} isRequired={required(f)} isSelected={Boolean(values[f.name])} onChange={e => update(f.name, e.currentTarget.checked)}>{f.label}</Checkbox> : <TextField aria-label={f.label} name={f.name} type={f.type === "keys" ? "text" : f.type ?? "text"} isRequired={required(f)} value={String(values[f.name])} onChange={e => update(f.name, e.currentTarget.value)} minLength={f.minLength} maxLength={f.maxLength ?? 1000} pattern={f.pattern} label={f.label} />}</div>)}
    {state.duplicates && <fieldset><legend>Matching contacts</legend><ul>{state.duplicates.matches.map(m => <li key={m.id}>{m.name}</li>)}</ul><Checkbox value="on" name="duplicateConfirmed" isRequired>Create a separate lead after reviewing these contacts</Checkbox><TextField name="duplicateReason" isRequired maxLength={1000} label="Reason" /></fieldset>}
    {prompt ? <HiddenField name="confirmed" value="on"/> :
      <Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Confirm {label.toLowerCase()}</Checkbox>}<SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>{label}</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </CommandForm>;
}
