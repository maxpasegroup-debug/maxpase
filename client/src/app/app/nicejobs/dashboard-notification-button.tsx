"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { participantHeaderCopy } from "@client/lib/participant-language";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Check, Mail } from "lucide-react";
import { dashboardNotificationAction } from "@server/view-actions/ssr-function";
export function DashboardNotificationButton({ id, realm, read, language }: { id: string; realm: string; read: boolean; language?: string }) {
  const copy = participantHeaderCopy(language);
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous: { message?: string; ok?: boolean; read?: boolean }, form: FormData) => { const result = await dashboardNotificationAction(previous, form); if (result.ok) router.refresh(); return { ...result, read }; }, { ok: false, message: "", read });
  const waitingForRefresh = state.ok && state.read === read;
  return <Form action={action}><HiddenField name="id" value={id} /><HiddenField name="realm" value={realm} /><HiddenField name="read" value={String(!read)} /><SubmitButton color="primary" className="nj-dashboard-button" pending={pending} pendingLabel="Saving…" isDisabled={waitingForRefresh} startContent={read ? <Mail size={16} /> : <Check size={16} />}>{read ? copy.markUnread : copy.markRead}</SubmitButton>{state.message && <Feedback tone={state.ok ? "success" : "danger"} toast={state.ok}>{state.message}</Feedback>}</Form>;
}
