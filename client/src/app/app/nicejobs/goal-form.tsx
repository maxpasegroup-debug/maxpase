"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox } from "@client/components/ui/primitives";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
export function GoalProposal({ realm, requestKey, previousGoalId, policies, siaId, siaStatus }: { realm: string; requestKey: string; previousGoalId?: string; policies: { id: string; name: string }[]; siaId: string | null; siaStatus: "AVAILABLE" | "NOT_CONFIGURED" | "NOT_AUTHORIZED" }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, form: FormData) => {
    form.set("operation", "GOAL_PLAN");
    form.set("command", JSON.stringify({ operation: "PROPOSE", idempotencyKey: requestKey, confirmed: form.get("confirmed") === "on", outcome: { outcome: form.get("outcome"), target: Number(form.get("target")), unit: form.get("unit") }, ...(previousGoalId ? { previousGoalId } : {}), ...(form.get("policyVersionId") ? { policyVersionId: form.get("policyVersionId") } : {}), ...(siaId && form.get("useSia") === "on" ? { siaId } : {}) }));
    const result = await applicationAction(s, form); if (result.success) router.refresh(); return result;
  }, {});
  return <Form className="nj-form" action={action}><HiddenField name="realm" value={realm} />
    <TextField name="outcome" isRequired minLength={3} maxLength={200} label="Your 30-day outcome" />
    <TextField name="target" type="number" isRequired min={1} max={1000000} step={1} label="Outcome quantity" />
    <TextField name="unit" isRequired maxLength={80} label="Unit" />
    <ChoiceField name="policyVersionId" label="Approved incentive rule (optional)"
      options={[{ value: "", label: "Work goal only; no earnings rule selected" }, ...policies.map(p => ({ value: p.id, label: p.name }))]} />
    {siaId ? <Checkbox value="on" name="useSia" defaultSelected>Use authorized TARA planning assistance</Checkbox> : <p>{siaStatus === "NOT_AUTHORIZED" ? "TARA planning is not authorized for your account." : "TARA planning is not configured."} A standard planning draft is available for manager review.</p>}
    <Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Prepare a proposal, not a promise of earnings</Checkbox>
    <SubmitButton color="primary" className="button" pending={pending} pendingLabel="Preparing..." isDisabled={!!state.success}>{previousGoalId ? "Propose target change" : "Prepare my plan"}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback>Plan drafted. Review it and request manager approval.</Feedback>}
  </Form>;
}
