"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Checkbox } from "@client/components/ui/primitives";
import { startTransition, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";

type Framework = { id: string; number: number; definition: { name: string; period: string; timezone: string } };
type Props = { realm: string; requestId: string; workers: { id: string; name: string }[]; frameworks: Framework[]; correction?: { id: string; assignmentId: string; frameworkVersionId: string; start: string; end: string } };
export function PerformanceSnapshotForm(props: Props) { return <SnapshotForm key={props.requestId} {...props} />; }
function SnapshotForm({ realm, requestId, workers, frameworks, correction }: Props) {
  const router = useRouter(), [selected, setSelected] = useState(correction?.frameworkVersionId ?? "");
  const framework = frameworks.find(f => f.id === selected), custom = framework?.definition.period === "CUSTOM";
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, f: FormData) => {
    try {
      const from = String(f.get("from")), until = String(f.get("until"));
      const c = { operation: "SNAPSHOT", confirmed: f.get("confirmed") === "on", idempotencyKey: requestId, assignmentId: f.get("assignmentId"), frameworkVersionId: f.get("frameworkVersionId"), from: custom ? new Date(from + "Z").toISOString() : from, until: custom ? new Date(until + "Z").toISOString() : until, ...(correction ? { supersedesId: correction.id, reason: f.get("reason") } : {}) };
      f.set("operation", "PERFORMANCE"); f.set("command", JSON.stringify(c)); const result = await applicationAction(s, f); if (result.success) router.refresh(); return result;
    } catch { return { error: "Check the period boundaries." }; }
  }, {});
  const original = (value?: string) => value ? custom ? value.slice(0, 19) : new Intl.DateTimeFormat("en-CA", { timeZone: framework?.definition.timezone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)) : undefined;
  return <Form method="post" className="nj-form" onSubmit={e => { e.preventDefault(); if (pending || state.success) return; const f = new FormData(e.currentTarget); startTransition(() => action(f)); }}><HiddenField name="realm" value={realm} /><ChoiceField name="assignmentId" aria-label="Worker" required defaultValue={correction?.assignmentId ?? ""} label="Worker"
      options={[{ value: "", label: "Select" }, ...workers.map(w => ({ value: w.id, label: w.name }))]} /><ChoiceField name="frameworkVersionId" aria-label="Published framework version" required value={selected} label="Published framework version" onValueChange={selectedValue => setSelected(selectedValue)}
      options={[{ value: "", label: "Select" }, ...frameworks.map(f => ({ value: f.id, label: `${f.definition.name} / v${f.number}` }))]} />{framework && <div key={selected}><TextField type={custom ? "datetime-local" : "date"} name="from" aria-label="Period start" isRequired step={custom ? "1" : undefined} defaultValue={original(correction?.start)} label={<>Period start ({custom ? "UTC" : framework.definition.timezone})</>} /><TextField type={custom ? "datetime-local" : "date"} name="until" aria-label="Period end" isRequired step={custom ? "1" : undefined} defaultValue={original(correction?.end)} label={<>Period end, exclusive ({custom ? "UTC" : framework.definition.timezone})</>} /></div>}{correction && <TextAreaField name="reason" isRequired maxLength={2000} label="Correction reason" />}<Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Confirm {correction ? "historical correction" : "snapshot generation"}</Checkbox><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Generating..." isDisabled={!!state.success}>{correction ? "Generate correction" : "Generate snapshot"}</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</Form>;
}
