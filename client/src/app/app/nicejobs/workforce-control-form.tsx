"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Checkbox } from "@client/components/ui/primitives";
import { startTransition, useActionState } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";

type Choice = { id: string; name: string };
function useCommand(operation: "AUTOMATION" | "WORKFORCE_EXCEPTION", realm: string, build: (form: FormData) => unknown) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (prior: ApplicationActionState, form: FormData) => {
    try {
      form.set("realm", realm); form.set("operation", operation); form.set("command", JSON.stringify(build(form)));
      const result = await applicationAction(prior, form); if (result.success) router.refresh(); return result;
    } catch { return { error: "Check the fields and try again." }; }
  }, {});
  return { state, action, pending };
}
function send(event: React.FormEvent<HTMLFormElement>, pending: boolean, success: string | undefined, action: (form: FormData) => void) {
  event.preventDefault(); if (pending || success) return; const form = new FormData(event.currentTarget); startTransition(() => action(form));
}
function CommandFeedback({ state, pending }: { state: ApplicationActionState; pending: boolean }) { return <>{pending && <Feedback>Saving...</Feedback>}{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</>; }

export function AutomationDraftForm({ realm, divisions, recipients, requestKey, selectedDivision, ruleId, expectedVersion, initial }: { realm: string; divisions: Choice[]; recipients: Choice[]; requestKey: string; selectedDivision?: string; ruleId?: string; expectedVersion?: number; initial?: { name: string; description?: string | null; trigger: string } }) {
  const { state, action, pending } = useCommand("AUTOMATION", realm, form => {
    const trigger = String(form.get("trigger"));
    const actions: Record<string, string> = { TASK_OVERDUE: "NOTIFY_OWNER", APPROVAL_PENDING: "REMIND_APPROVER", PROJECT_BLOCKED: "FLAG_ATTENTION" };
    return { operation: "DRAFT", idempotencyKey: requestKey, ...(ruleId ? { ruleId, expectedVersion } : {}), reason: String(form.get("reason")), definition: { organizationId: String(form.get("organizationId")), name: String(form.get("name")), description: String(form.get("description")), enabled: false, trigger, action: actions[trigger], condition: { recipientUserId: String(form.get("recipientUserId")), minimumAgeMinutes: Number(form.get("minimumAgeMinutes")) } } };
  });
  return <Form method="post" className="nj-form" onSubmit={e => send(e, pending, state.success, action)}><ChoiceField name="organizationId" required defaultValue={selectedDivision ?? ""} label="Division"
      options={[{ value: "", label: "Select division" }, ...divisions.map(d => ({ value: d.id, label: d.name }))]} /><TextField name="name" isRequired maxLength={200} defaultValue={initial?.name} label="Workflow name" /><TextField name="description" maxLength={500} defaultValue={initial?.description ?? ""} label="Description" /><ChoiceField name="trigger" required defaultValue={initial?.trigger ?? "TASK_OVERDUE"} label="Condition"
      options={[{ value: "TASK_OVERDUE", label: "Task overdue" }, { value: "APPROVAL_PENDING", label: "Approval pending" }, { value: "PROJECT_BLOCKED", label: "Project blocked" }]} /><TextField name="minimumAgeMinutes" type="number" min="0" max="525600" defaultValue="0" isRequired label="Minimum age in minutes" /><ChoiceField name="recipientUserId" required label="Recipient"
      options={[{ value: "", label: "Select authorized account" }, ...recipients.map(r => ({ value: r.id, label: r.name }))]} /><TextAreaField name="reason" isRequired minLength={3} maxLength={500} label="Reason" /><Checkbox isRequired isDisabled={pending || !!state.success}>Confirm draft creation</Checkbox><SubmitButton color="primary" className="button" pending={pending} isDisabled={!!state.success || !selectedDivision}>{ruleId ? "Create new version" : "Create draft"}</SubmitButton><CommandFeedback state={state} pending={pending} /></Form>;
}

export function WorkforceCommandForm({ realm, operation, command, label, ownerChoices }: { realm: string; operation: "AUTOMATION" | "WORKFORCE_EXCEPTION"; command: Record<string, unknown>; label: string; ownerChoices?: Choice[] }) {
  const { state, action, pending } = useCommand(operation, realm, form => ({ ...command, ...(form.has("reason") ? { reason: String(form.get("reason")) } : {}), ...(form.has("ownerUserId") ? { ownerUserId: String(form.get("ownerUserId")) } : {}) }));
  return <Form method="post" className="nj-form" onSubmit={e => send(e, pending, state.success, action)}>{ownerChoices && <ChoiceField name="ownerUserId" required label="Responsible account"
      options={[{ value: "", label: "Select account" }, ...ownerChoices.map(o => ({ value: o.id, label: o.name }))]} />}{!["PROCESS_EVENT", "PROCESS_DUE"].includes(String(command.operation)) && <TextAreaField name="reason" isRequired minLength={3} maxLength={500} label="Reason" />}<Checkbox isRequired isDisabled={pending || !!state.success}>Confirm {label.toLowerCase()}</Checkbox><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>{label}</SubmitButton><CommandFeedback state={state} pending={pending} /></Form>;
}

export function AutomationScheduleForm({ realm, ruleId }: { realm: string; ruleId: string }) {
  const { state, action, pending } = useCommand("AUTOMATION", realm, form => ({ operation: "SCHEDULE", ruleId, reason: String(form.get("reason")), job: { ruleId, nextRunAt: new Date(String(form.get("nextRunAt")) + ":00Z").toISOString(), timezone: "UTC", intervalMinutes: Number(form.get("intervalMinutes")), maxRuns: Number(form.get("maxRuns")), maxAttempts: Number(form.get("maxAttempts")) } }));
  return <Form method="post" className="nj-form" onSubmit={e => send(e, pending, state.success, action)}><TextField name="nextRunAt" type="datetime-local" isRequired label="First run (UTC)" /><TextField name="intervalMinutes" type="number" min="1" max="525600" defaultValue="1440" isRequired label="Interval (minutes)" /><TextField name="maxRuns" type="number" min="1" max="1000" defaultValue="1" isRequired label="Maximum runs" /><TextField name="maxAttempts" type="number" min="1" max="3" defaultValue="3" isRequired label="Maximum attempts" /><TextAreaField name="reason" isRequired minLength={3} maxLength={500} label="Reason" /><Checkbox isRequired isDisabled={pending || !!state.success}>Confirm UTC schedule</Checkbox><SubmitButton color="primary" className="button" pending={pending} isDisabled={!!state.success}>Record schedule</SubmitButton><CommandFeedback state={state} pending={pending} /></Form>;
}
