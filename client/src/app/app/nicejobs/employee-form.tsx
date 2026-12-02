"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
export type EmployeeField = { name: string; label: string; type?: "text" | "textarea" | "date" | "datetime-local" | "checkbox" | "select"; required?: boolean; value?: string; choices?: { id: string; name: string }[] };
export function EmployeeCommand({ realm, command, label, fields = [] }: { realm: string; command: Record<string, unknown>; label: string; fields?: EmployeeField[] }) {
  return <EmployeeCommandForm key={String(command.idempotencyKey)} realm={realm} command={command} label={label} fields={fields} />;
}
function EmployeeCommandForm({ realm, command, label, fields }: { realm: string; command: Record<string, unknown>; label: string; fields: EmployeeField[] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, form: FormData) => {
    const data: Record<string, unknown> = { ...command, confirmed: form.get("confirmed") === "on" };
    for (const field of fields) {
      const value = form.get(field.name);
      if (field.type === "checkbox") data[field.name] = value === "on";
      else if (value) { if (field.name === "evidence") data.evidence = { text: value }; else data[field.name] = field.type === "datetime-local" ? new Date(String(value) + "Z").toISOString() : value; }
    }
    form.set("operation", "EMPLOYEE"); form.set("command", JSON.stringify(data));
    const result = await applicationAction(s, form); if (result.success) router.refresh(); return result;
  }, {});
  return <Form action={action} className="nj-form"><HiddenField name="realm" value={realm} />
    {fields.map(f => <div key={f.name} className="nj-field">{f.type === "textarea" ? <TextAreaField aria-label={f.label} name={f.name} isRequired={f.required} maxLength={f.name === "reason" || f.name === "correctionReason" ? 1000 : 4000} defaultValue={f.value} label={f.label} /> : f.type === "select" ? <ChoiceField aria-label={f.label} name={f.name} required={f.required} defaultValue={f.value ?? ""} label={f.label}
      options={[{ value: "", label: "Select" }, ...(f.choices?.map(c => ({ value: c.id, label: c.name })) ?? [])]} /> : <TextField aria-label={f.label} name={f.name} type={f.type ?? "text"} isRequired={f.required} maxLength={200} defaultValue={f.value} label={f.label} />}</div>)}
    <Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Confirm {label.toLowerCase()}</Checkbox>
    <SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>{label}</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </Form>;
}
export function WorkerSia({ realm, requestKeys, thread }: { realm: string; thread?:string; requestKeys: string[] }) {
  const router = useRouter();
  const [requestKey, setRequestKey] = useState(requestKeys[0]);
  const [message, setMessage] = useState("");
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, form: FormData) => { const result = await applicationAction(s, form); if (result.response) { setRequestKey(crypto.randomUUID()); router.refresh(); } return result; }, {});
  return <section className="nj-worker-sia"><h2>TARA</h2><p>Ask about your assigned work. TARA currently supports the suggested questions and cannot make manager decisions.</p><Form action={action} className="nj-form"><HiddenField name="realm" value={realm} /><HiddenField name="operation" value="EMPLOYEE_SIA" />{thread && <HiddenField name="thread" value={thread}/>}<HiddenField name="idempotencyKey" value={requestKey} /><TextAreaField name="message" value={message} onChange={event => { if (state.error) setRequestKey(crypto.randomUUID()); setMessage(event.target.value); }} isRequired maxLength={2000} isDisabled={pending} label="Ask TARA" /><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Checking work...">Ask TARA</SubmitButton></Form>
    <div className="nj-quick-actions">{["What should I do first?", "What is my monthly earning target?", "Show my verified admissions", "Show my recorded monthly earnings", "Show my tasks", "What's overdue?", "Help me with this task", "I'm blocked", "Submit today's report", "Show my leads", "Show my follow-ups", "Show my SOP", "Show my resources", "Show my messages", "How am I doing?", "What should I improve?", "What are my current improvement objectives?"].map(q => <Button key={q} type="button" onClick={() => { setRequestKey(crypto.randomUUID()); setMessage(q); }} isDisabled={pending}>{q}</Button>)}</div>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.response && <Feedback>{typeof state.response.context.participantAnswer === "string" ? state.response.context.participantAnswer : "Open the conversation below to review the response."}</Feedback>}
  </section>;
}
