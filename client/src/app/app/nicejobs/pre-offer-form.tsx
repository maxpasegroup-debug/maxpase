"use client";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { PendingLabel } from "@client/components/ui/pending-label";
import { useActionState, useState } from "react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import type { FormConfiguration } from "@server/services/nicejobs/application-configuration";
import { Check } from "lucide-react";

export function PreOfferForm({ realm, reference, detail }: { realm: string; reference: string; detail: { revision: number; fingerprint: string; passed: boolean; accepted: boolean; actionable: boolean; form: FormConfiguration; policies: { key: string; title: string; version: string; text: string }[]; videoUrl: string; videoTitle: string; videoVersion: string; attempts: number; maxAttempts: number } }) {
  const [ended, setEnded] = useState(false);
  const [state, action, pending] = useActionState(async (previous: ApplicationActionState, form: FormData) => {
    const answers: Record<string, unknown> = {};
    for (const field of detail.form.fields) {
      const value = form.get(field.key);
      if (value !== null && value !== "") answers[field.key] = field.type === "BOOLEAN" ? value === "true" : field.type === "NUMBER" ? Number(value) : field.type === "MULTI_SELECT" ? form.getAll(field.key) : value;
    }
    form.set("operation", "PRE_OFFER"); form.set("realm", realm);
    form.set("command", JSON.stringify({ reference, revision: detail.revision, fingerprint: detail.fingerprint, idempotencyKey: crypto.randomUUID(), action: detail.passed ? "ACCEPT_POLICIES" : "COMPLETE_ORIENTATION", acknowledged: form.get("acknowledged") === "on", ...(!detail.passed ? { answers } : {}) }));
    return applicationAction(previous, form);
  }, {} as ApplicationActionState);
  return <section className="nj-recruitment"><h2>Orientation and policies</h2><h3>{detail.videoTitle} / {detail.videoVersion}</h3>
    <video key={detail.videoUrl} controls preload="metadata" src={detail.videoUrl} onEnded={() => setEnded(true)} style={{ width: "100%", maxWidth: 800, aspectRatio: "16 / 9", background: "#171717" }} aria-label={detail.videoTitle} />
    <p>{detail.passed ? "Comprehension passed" : `Comprehension attempts: ${detail.attempts} / ${detail.maxAttempts}`}</p>
    {detail.passed && detail.policies.map(policy => <section key={policy.key}><h3>{policy.title} / Version {policy.version}</h3><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{policy.text}</p></section>)}
    {detail.accepted ? <Feedback>Current policies acknowledged</Feedback> : detail.actionable && (detail.passed || detail.attempts < detail.maxAttempts) && <Form action={action} className="nj-form"><fieldset disabled={pending || !!state.success}>
      {!detail.passed && detail.form.fields.map(field => <div key={field.key} className="nj-field">{["BOOLEAN", "SELECT", "MULTI_SELECT"].includes(field.type) ? <ChoiceField name={field.key} required={field.required} multiple={field.type === "MULTI_SELECT"} label={field.label}
      options={[{ value: "", label: "Select" }, ...(field.type === "BOOLEAN" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }] : field.options?.map(option => ({ label: option })) ?? [])]} /> : <TextField name={field.key} type={field.type === "NUMBER" ? "number" : "text"} isRequired={field.required} maxLength={500} label={field.label} />}</div>)}
      <Checkbox value="on" className="nj-check" name="acknowledged" isRequired>{detail.passed ? "I have read and agree to all policy versions shown above." : "I completed this orientation video and answered the check myself."}</Checkbox>
      <Button color="primary" className="button" isDisabled={pending || !detail.passed && !ended} type="submit">{pending ? <PendingLabel /> : <Check size={16} />}{detail.passed ? "Agree to policies" : "Complete comprehension check"}</Button>
    </fieldset>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</Form>}
  </section>;
}
