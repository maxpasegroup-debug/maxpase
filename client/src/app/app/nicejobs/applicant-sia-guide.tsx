"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextAreaField } from "@client/components/ui/form-fields";
import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import { Button } from "@client/components/ui/primitives";
import { useActionState, useState } from "react";
import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";

export function ApplicantSiaGuide({ realm, reference, available, idempotencyKey, thread }: { realm: string; reference: string; available: boolean; thread?:string; idempotencyKey: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("Help me complete this application");
  const [state, action, pending] = useActionState(async (previous: ApplicationActionState, form: FormData) => {
    const result = await applicationAction(previous, form);
    if (result.response) { setRequestKey(crypto.randomUUID()); router.refresh(); }
    return result;
  }, {} as ApplicationActionState);
  const [requestKey, setRequestKey] = useState(idempotencyKey);
  return <section className="nj-applicant-guide"><h2><Sparkles size={20} /> TARA application guide</h2>{available ? <><p>Ask about this job application. TARA currently supports the suggested questions below and reads only your authorized record.</p><Form action={action} className="nj-form" aria-busy={pending}><HiddenField name="realm" value={realm} /><HiddenField name="operation" value="APPLICANT_SIA" />{thread && <HiddenField name="thread" value={thread}/>}<HiddenField name="reference" value={reference} /><HiddenField name="idempotencyKey" value={requestKey} /><TextAreaField name="message" value={message} onChange={event => { if (state.error) setRequestKey(crypto.randomUUID()); setMessage(event.target.value); }} isRequired maxLength={2000} isDisabled={pending} label={"Your message"} /><div className="nj-quick-actions">{["Help me complete this application", "Explain the application questions", "What happens after I submit?", "Show the published opportunity terms"].map(prompt => <Button key={prompt} type="button" onClick={() => { setRequestKey(crypto.randomUUID()); setMessage(prompt); }} isDisabled={pending}>{prompt}</Button>)}</div><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Preparing guidance..." startContent={<Sparkles size={16} aria-hidden="true" />}>Ask TARA</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{pending ? <ResponseSkeleton label="Preparing guidance..." /> : state.response && <Feedback>{typeof state.response.context.participantAnswer === "string" ? state.response.context.participantAnswer : "Open the conversation below to review the response."}</Feedback>}</Form></> : <p>TARA assistance is not enabled for your account yet. You can complete the guided questions below.</p>}</section>;
}
