"use client";
import { Feedback } from "@client/components/ui/feedback";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { PendingLabel } from "@client/components/ui/pending-label";
import { Button } from "@client/components/ui/primitives";
import { useActionState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";

export type InterviewQuestion = { key: string; question: string; type: string; required: boolean; order: number; weight: number; active: boolean; options?: string[] };
export function RecruitmentCommand({ realm, command, label, children, questions = [] }: { realm: string; command: Record<string, unknown>; label: string; children?: ReactNode; questions?: InterviewQuestion[] }) {
  const [state, action, pending] = useActionState(async (previous: ApplicationActionState, form: FormData) => {
    const payload = { ...command };
    for (const key of ["reason", "location", "instructions", "candidateMessage", "recommendation", "approvalId", "decision"]) if (form.get(key)) payload[key] = form.get(key);
    if (form.get("acceptTerms") === "on") payload.acceptTerms = true;
    if (form.get("scheduledAt")) payload.scheduledAt = String(form.get("scheduledAt")) + ":00.000Z";
    if (form.has("interviewerIds")) payload.interviewerIds = form.getAll("interviewerIds");
    if (questions.length) {
      const answers: Record<string, unknown> = {}, scores: Record<string, number> = {};
      for (const q of questions.filter(q => q.active)) {
        const value = form.get("answer:" + q.key);
        if (value !== null && value !== "") answers[q.key] = q.type === "MULTI_SELECT" ? form.getAll("answer:" + q.key) : q.type === "RATING" ? Number(value) : q.type === "YES_NO" ? value === "true" : value;
        if (form.get("score:" + q.key) !== null && form.get("score:" + q.key) !== "") scores[q.key] = Number(form.get("score:" + q.key));
      }
      payload.answers = answers; payload.scores = scores;
    }
    if (form.has("content:terms")) payload.content = Object.fromEntries(["startDate", "compensation", "incentives", "expectations", "trainingRequirements", "restLeave", "exitConditions", "terms"].map(key => [key, form.get("content:" + key) || null]));
    form.set("operation", "RECRUITMENT"); form.set("realm", realm); form.set("command", JSON.stringify(payload));
    return applicationAction(previous, form);
  }, {} as ApplicationActionState);
  return <ConfirmationForm action={action} className="nj-form" prompt={label + "?"}><fieldset disabled={pending || !!state.success}>{children}
    {questions.filter(q => q.active).sort((a, b) => a.order - b.order).map(q => <fieldset key={q.key}><legend>{q.question}</legend>{["SINGLE_SELECT", "MULTI_SELECT", "YES_NO"].includes(q.type) ? <ChoiceField name={"answer:" + q.key} required={q.required} multiple={q.type === "MULTI_SELECT"} aria-label={q.question}
      options={[{ value: "", label: "Select" }, ...(q.type === "YES_NO" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }] : q.options?.map(o => ({ label: o })) ?? [])]} /> : q.type === "RATING" ? <TextField aria-label={q.question} name={"answer:" + q.key} type="number" min={0} max={10} isRequired={q.required} /> : <TextAreaField aria-label={q.question} name={"answer:" + q.key} isRequired={q.required} maxLength={4000} />}<TextField name={"score:" + q.key} type="number" min={0} max={10} step="any" isRequired={q.required} label="Score (0-10)" /></fieldset>)}
    <Button color="primary" className="button" isDisabled={pending || !!state.success} type="submit">{pending ? <PendingLabel /> : <Check size={16} />}{pending ? "Saving" : label}</Button></fieldset>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</ConfirmationForm>;
}
