"use client";
import { useActionState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";

export function MonthlyActivityForm({ realm, command, label, children }: { realm: string; command: Record<string, unknown>; label: string; children?: ReactNode }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (prior: ApplicationActionState, form: FormData) => {
    const data = { ...command, confirmed: form.get("confirmed") === "on" };
    if (command.operation === "TEMPLATE") Object.assign(data, { title: form.get("title"), description: form.get("description") ?? "",
      frequency: form.get("frequency"), weekday: form.get("frequency") === "WEEKLY" ? Number(form.get("weekday")) : null, evidenceRequired: form.get("evidenceRequired") === "on" });
    if (command.operation === "CLOSE") Object.assign(data, { reason: form.get("reason") });
    form.set("realm", realm);
    form.set("operation", "MONTHLY_ACTIVITY");
    form.set("command", JSON.stringify(data));
    const result = await applicationAction(prior, form);
    if (result.success) router.refresh();
    return result;
  }, {});
  return <Form action={action} className="nj-form">{children}
    <Checkbox name="confirmed" value="on" isRequired>Confirm {label.toLowerCase()}</Checkbox>
    <SubmitButton color="primary" pending={pending} pendingLabel="Saving…">{label}</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success">{state.success}</Feedback>}
  </Form>;
}
