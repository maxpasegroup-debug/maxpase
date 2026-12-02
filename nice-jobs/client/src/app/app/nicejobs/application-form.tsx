"use client";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Feedback } from "@client/components/ui/feedback";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { useViewMotion } from "@client/components/ui/view-motion";
import { FormPendingLabel, PendingLabel } from "@client/components/ui/pending-label";
import { Link } from "@client/components/ui/navigation";
import { useActionState, useState, useRef, useEffect, type ReactNode } from "react";
import { Check, Send, ArrowLeft, ArrowRight, ListChecks, MessagesSquare } from "lucide-react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { matches, validateAnswers, type Answers, type FormConfiguration } from "@server/services/nicejobs/application-configuration";
import { applicationFieldHint } from "@server/services/nicejobs/application-guidance";

export function ApplicationCommand({ realm, operation, reference, revision = 0, label, children, base, confirm = false, versionId }: { realm: string; operation: string; reference?: string; revision?: number; label: string; children?: ReactNode; base?: string; confirm?: boolean; versionId?: string }) {
  const [state, action, pending] = useActionState(applicationAction, {} as ApplicationActionState);
  return <ConfirmationForm action={action} className="nj-form" prompt={confirm ? label + "?" : undefined}>
    <HiddenField name="realm" value={realm} /><HiddenField name="operation" value={operation} /><HiddenField name="reference" value={reference ?? ""} /><HiddenField name="revision" value={revision} /><HiddenField name="versionId" value={versionId ?? ""} />
    <fieldset disabled={pending}>{children}<Button color="primary" className="button" isDisabled={pending || !!state.success} type="submit">{pending ? <PendingLabel /> : <Check size={16} />}{pending ? "Saving" : label}</Button></fieldset>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success">{state.success} {base && state.reference && <Link href={`${base}${base.includes("?") ? "&" : "?"}reference=${state.reference}`}>Open application</Link>}</Feedback>}
  </ConfirmationForm>;
}
export function CandidateApplicationForm({ realm, reference, revision, form, initial, stage = "all" }: { realm: string; reference: string; revision: number; form: FormConfiguration; initial: Answers; stage?: "all" | "short" | "detailed" }) {
  const [answers, setAnswers] = useState(initial), [review, setReview] = useState(false);
  const [guided, setGuided] = useState(true), [step, setStep] = useState(0), [validationError, setValidationError] = useState("");
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const [state, action, pending] = useActionState(applicationAction, {} as ApplicationActionState);
  const visible = form.fields.filter(field => (stage === "all" || field.phase === (stage === "short" ? "SHORT" : "DETAILED")) && (!field.when || matches(field.when, answers)));
  const submitOperation = stage === "short" ? "START" : stage === "detailed" ? "COMPLETE_DETAILS" : "SUBMIT";
  const index = Math.min(step, Math.max(0, visible.length - 1));
  useEffect(() => { if (guided && step > 0) questionHeading.current?.focus(); }, [guided, step]);
  const panel = useViewMotion<HTMLFormElement>(review ? "review" : guided ? "question-" + index : "all");
  const update = (key: string, value: Answers[string] | undefined) => { setValidationError(""); setAnswers(prior => {
    const next = { ...prior }; if (value === undefined || value === "") delete next[key]; else next[key] = value;
    for (const f of form.fields) if (f.when && !matches(f.when, next)) delete next[f.key];
    return next;
  }); };
  const reviewAnswers = () => {
    try { validateAnswers(form, answers, true, stage === "short" ? "SHORT" : "ALL"); setValidationError(""); setReview(true); }
    catch (error) { setValidationError(error instanceof Error ? error.message : "Check your answers."); }
  };
  const nextQuestion = () => {
    const field = visible[index], value = field && answers[field.key];
    if (field?.required && (value === undefined || value === "" || Array.isArray(value) && !value.length)) { setValidationError("Required: " + field.label); return; }
    try { validateAnswers(form, answers, false); setValidationError(""); setStep(index + 1); }
    catch (error) { setValidationError(error instanceof Error ? error.message : "Check your answer."); }
  };
  return <Form ref={panel} action={action} className="nj-form">
    <HiddenField name="realm" value={realm} /><HiddenField name="reference" value={reference} /><HiddenField name="revision" value={revision} /><HiddenField name="answers" value={JSON.stringify(answers)} />
    {review ? <><h2>Review your {stage === "short" ? "interest" : "application"}</h2>{visible.length ? <dl className="nj-detail">{visible.map(f => <div key={f.key}><dt>{f.label}</dt><dd>{String(answers[f.key] ?? "Not provided")}</dd></div>)}</dl> : <p>Your account and selected job will be recorded. Orientation is an invitation, not an offer.</p>}<Checkbox name="acceptApplicationTerms" value="accepted" isRequired>I accept the application terms and consent to review of these answers.</Checkbox><Button type="button" className="button button-secondary" isDisabled={pending} onClick={() => setReview(false)}><ArrowLeft size={16} />Back to questions</Button></> : <>{visible.length > 0 && <div className="nj-guidance-modes" role="group" aria-label="Application question view"><Button type="button" aria-pressed={guided} onClick={() => setGuided(true)}><MessagesSquare size={16} />Guided</Button><Button type="button" aria-pressed={!guided} onClick={() => setGuided(false)}><ListChecks size={16} />All questions</Button></div>}{guided && visible.length > 0 && <h2 ref={questionHeading} tabIndex={-1} className="nj-question-heading">Question {index + 1} of {visible.length}</h2>}<fieldset disabled={pending || !!state.success}>{(guided ? visible.slice(index, index + 1) : visible).map(f => <div key={f.key} className="nj-field">{f.type === "TEXTAREA" ? <TextAreaField maxLength={4000} value={String(answers[f.key] ?? "")} onChange={e => update(f.key, e.target.value)} label={<>{f.label}{f.required && " *"}</>} /> : ["SELECT", "MULTI_SELECT", "BOOLEAN"].includes(f.type) ? <ChoiceField multiple={f.type === "MULTI_SELECT"} value={f.type === "MULTI_SELECT" ? answers[f.key] as string[] ?? [] : String(answers[f.key] ?? "")} label={<>{f.label}{f.required && " *"}</>} onValueChange={(selectedValue, selectedValues) => update(f.key, f.type === "MULTI_SELECT" ? selectedValues : f.type === "BOOLEAN" ? selectedValue === "" ? undefined : selectedValue === "true" : selectedValue)}
      options={[...(f.type !== "MULTI_SELECT" ? [{ value: "", label: "Select" }] : []), ...(f.type === "BOOLEAN" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }] : f.options?.map(o => ({ label: o })) ?? [])]} /> : <TextField type={f.type === "NUMBER" ? "number" : f.type === "DATE" ? "date" : f.type === "EMAIL" ? "email" : f.type === "PHONE" ? "tel" : "text"} step={f.type === "NUMBER" ? "any" : undefined} maxLength={f.type === "DOCUMENT_REFERENCE" ? 200 : 500} value={String(answers[f.key] ?? "")} onChange={e => update(f.key, f.type === "NUMBER" ? e.target.value === "" ? undefined : Number(e.target.value) : e.target.value)} label={<>{f.label}{f.required && " *"}</>} />}<small id={`hint-${f.key}`}>{applicationFieldHint(f)}</small></div>)}</fieldset>{guided && visible.length > 1 && <div className="nj-actions"><Button type="button" className="button button-secondary" isDisabled={pending || index === 0} onClick={() => { setValidationError(""); setStep(index - 1); }}><ArrowLeft size={16} />Previous</Button>{index < visible.length - 1 && <Button color="primary" type="button" className="button" isDisabled={pending} onClick={nextQuestion}>Next question<ArrowRight size={16} /></Button>}</div>}</>}
    {!state.success && <div className="nj-actions"><Button className="button button-secondary" type="submit" name="operation" value="SAVE" isDisabled={pending}><FormPendingLabel operation="SAVE">Save {stage === "detailed" ? "answers" : "draft"}</FormPendingLabel></Button>{review ? <Button color="primary" key="submit" className="button" type="submit" name="operation" value={submitOperation} isDisabled={pending}><FormPendingLabel operation={submitOperation} pendingText="Submitting"><Send size={16} />{stage === "short" ? "Request orientation" : stage === "detailed" ? "Submit detailed application" : "Submit application"}</FormPendingLabel></Button> : (!guided || index >= visible.length - 1) && <Button color="primary" key="review" className="button" type="button" onClick={reviewAnswers} isDisabled={pending}>Review {stage === "short" ? "interest" : "application"}</Button>}</div>}
    {validationError && <Feedback tone="danger">{validationError}</Feedback>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </Form>;
}
