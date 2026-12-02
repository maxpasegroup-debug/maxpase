"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Checkbox } from "@client/components/ui/primitives";
import { startTransition, useActionState } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { toMinor, type currencyDigits } from "@server/services/nicejobs/money";
export function FinanceAdjustmentForm({ realm, walletId, currency, policies, canPrivate, requestId }: { realm: string; walletId: string; currency: keyof typeof currencyDigits; policies: { id: string; name: string }[]; canPrivate: boolean; requestId: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, f: FormData) => {
    try {
      const get = (k: string) => String(f.get(k) ?? "");
      f.set("operation", "FINANCE"); f.set("command", JSON.stringify({ operation: "ADJUSTMENT_CREATE", walletId, policyVersionId: get("policyVersionId"), direction: get("direction"), amountMinor: toMinor(get("amount"), currency), reason: get("reason"), description: get("description"), ...(canPrivate && get("privateNote") ? { privateNote: get("privateNote") } : {}), confirmed: f.get("confirmed") === "on", idempotencyKey: requestId }));
      const result = await applicationAction(s, f); if (result.success) router.refresh(); return result;
    } catch { return { error: "Enter a positive amount with the correct currency precision." }; }
  }, {});
  return <Form method="post" className="nj-form" onSubmit={e => { e.preventDefault(); if (pending || state.success) return; const f = new FormData(e.currentTarget); startTransition(() => action(f)); }}><HiddenField name="realm" value={realm} /><ChoiceField aria-label="Adjustment policy" name="policyVersionId" required label="Adjustment policy"
      options={[{ value: "", label: "Select" }, ...policies.map(p => ({ value: p.id, label: p.name }))]} /><ChoiceField aria-label="Direction" name="direction" required label="Direction"
      options={[{ value: "", label: "Select" }, { value: "CREDIT", label: "Credit" }, { value: "DEBIT", label: "Debit" }]} /><TextField aria-label={"Amount (" + currency + ")"} name="amount" isRequired inputMode="decimal" maxLength={30} label={<>Amount ({currency})</>} /><TextField aria-label="Worker-visible description" name="description" isRequired maxLength={2000} label="Worker-visible description" /><TextAreaField aria-label="Reason" name="reason" isRequired maxLength={2000} label="Reason" />{canPrivate && <TextAreaField aria-label="Private management note" name="privateNote" maxLength={2000} label="Private management note" />}<Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Confirm adjustment proposal for independent review</Checkbox><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>Create adjustment proposal</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</Form>;
}
