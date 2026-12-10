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
import { Anchor } from "@client/components/ui/navigation";
import { useActionState, useState, useRef, useEffect, type ReactNode } from "react";
import { Check, Send, X, ArrowLeft, ArrowRight, ListChecks, MessagesSquare } from "lucide-react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { matches, validateAnswers, type Answers, type FormConfiguration } from "@server/services/nicejobs/application-configuration";
import { applicationFieldHint } from "@server/services/nicejobs/application-guidance";

export function ApplicationCommand({ realm, operation, reference, revision = 0, label, children, base, confirm = false, versionId }: { realm: string; operation: string; reference?: string; revision?: number; label: string; children?: ReactNode; base?: string; confirm?: boolean; versionId?: string }) {
  const [state, action, pending] = useActionState(applicationAction, {} as ApplicationActionState);
  const Icon = operation === "CREATE" ? ArrowRight : operation === "WITHDRAW" ? X : Check;
  return <ConfirmationForm action={action} className="nj-form" prompt={confirm ? label + "?" : undefined} confirmLabel={operation === "WITHDRAW" ? label : undefined}>
    <HiddenField name="realm" value={realm} /><HiddenField name="operation" value={operation} /><HiddenField name="reference" value={reference ?? ""} /><HiddenField name="revision" value={revision} /><HiddenField name="versionId" value={versionId ?? ""} />
    <fieldset disabled={pending}>{children}<Button color="primary" className="button" isDisabled={pending || !!state.success} type="submit">{pending ? <PendingLabel /> : <Icon size={16} aria-hidden="true"/>}{pending ? "Saving" : label}</Button></fieldset>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success">{state.success} {base && state.reference && <Anchor href={`${base}${base.includes("?") ? "&" : "?"}reference=${state.reference}`}>Open application</Anchor>}</Feedback>}
  </ConfirmationForm>;
}
export function CandidateApplicationForm({ realm, reference, revision, form, initial, stage = "all" }: { realm: string; reference: string; revision: number; form: FormConfiguration; initial: Answers; stage?: "all" | "short" | "detailed" }) {
  const [answers, setAnswers] = useState(initial), [review, setReview] = useState(false);
  const [guided, setGuided] = useState(true), [step, setStep] = useState(0), [validationError, setValidationError] = useState("");
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const fieldRefs = useRef(new Map<string, HTMLDivElement>());
  const [invalidField, setInvalidField] = useState("");
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  const [state, action, pending] = useActionState(applicationAction, {} as ApplicationActionState);
  const visible = form.fields.filter(field => (stage === "all" || field.phase === (stage === "short" ? "SHORT" : "DETAILED")) && (!field.when || matches(field.when, answers)));
  const submitOperation = stage === "short" ? "START" : stage === "detailed" ? "COMPLETE_DETAILS" : "SUBMIT";
  const index = Math.min(step, Math.max(0, visible.length - 1));
  useEffect(() => {
    if (guided && step > 0) questionHeading.current?.focus();
  }, [guided, step]);
  useEffect(() => {
    if (invalidField) fieldRefs.current.get(invalidField)?.focus();
  }, [invalidField, validationError]);
  const panel = useViewMotion<HTMLFormElement>(review ? "review" : guided ? "question-" + index : "all");
  const update = (key: string, value: Answers[string] | undefined) => { setInvalidField(""); setValidationError(""); setAnswers(prior => {
    const next = { ...prior }; if (value === undefined || value === "") delete next[key]; else next[key] = value;
    for (const f of form.fields) if (f.when && !matches(f.when, next)) delete next[f.key];
    return next;
  }); };
  function showError(message: string, key?: string) {
    const position = visible.findIndex(f => key ? f.key === key :
      message === "Required: " + f.label || message === "Check " + f.label);
    setValidationError(message);
    setInvalidField(visible[position]?.key ?? "");
    if (position >= 0 && guided) setStep(position);
  }
  const reviewAnswers = () => {
    try { validateAnswers(form, answers, true, stage === "short" ? "SHORT" : "ALL"); setValidationError(""); setReview(true); }
    catch (error) { showError(error instanceof Error ? error.message : "Check your answers."); }
  };
  const nextQuestion = () => {
    const field = visible[index], value = field && answers[field.key];
    if (field?.required && (value === undefined || value === "" || Array.isArray(value) && !value.length)) { showError("Required: " + field.label, field.key); return; }
    try { validateAnswers(form, answers, false); setValidationError(""); setStep(index + 1); }
    catch (error) { showError(error instanceof Error ? error.message : "Check your answer."); }
  };
  function renderQuestion(field: FormConfiguration["fields"][number]) {
    const { key, type } = field;
    const value = answers[key];
    const invalid = Boolean(validationError && invalidField === key);
    const hintId = `hint-${key}`, errorId = `error-${key}`;
    const fieldLabel = <>{field.label}{field.required && " *"}</>;
    const description = invalid ? `${hintId} ${errorId}` : hintId;
    let input;
    if (type === "TEXTAREA") {
      input = <TextAreaField label={fieldLabel} maxLength={4000} value={String(value ?? "")}
        aria-invalid={invalid || undefined} aria-describedby={description} onChange={e => update(key, e.target.value)}/>;
    } else if (["SELECT", "MULTI_SELECT", "BOOLEAN"].includes(type)) {
      const multiple = type === "MULTI_SELECT";
      const options = type === "BOOLEAN"
        ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }]
        : field.options?.map(option => ({ label: option })) ?? [];
      input = <ChoiceField label={fieldLabel} multiple={multiple}
        value={multiple && Array.isArray(value) ? value : String(value ?? "")}
        options={multiple ? options : [{ value: "", label: "Select" }, ...options]}
        onValueChange={(selected, items) => update(key, multiple ? items : type === "BOOLEAN" && selected ? selected === "true" : selected)}/>;
    } else {
      const inputType = type === "NUMBER" ? "number" : type === "DATE" ? "date" : type === "EMAIL" ? "email" : type === "PHONE" ? "tel" : "text";
      input = <TextField label={fieldLabel} type={inputType} step={type === "NUMBER" ? "any" : undefined}
        maxLength={type === "DOCUMENT_REFERENCE" ? 200 : 500} value={String(value ?? "")}
        aria-invalid={invalid || undefined} aria-describedby={description}
        onChange={e => update(key, type === "NUMBER" && e.target.value ? Number(e.target.value) : e.target.value)}/>;
    }
    return <div key={key} className="nj-field" tabIndex={-1} role="group" aria-label={field.label} aria-describedby={description}
      ref={node => { if (node) fieldRefs.current.set(key, node); else fieldRefs.current.delete(key); }}>
      {input}<small id={hintId}>{applicationFieldHint(field)}</small>
      {invalid && <div id={errorId}><Feedback tone="danger">{validationError}</Feedback></div>}
    </div>;
  }

  return <Form ref={panel} action={action} aria-busy={pending} className="nj-form">
    <HiddenField name="realm" value={realm}/><HiddenField name="reference" value={reference}/>
    <HiddenField name="revision" value={revision}/><HiddenField name="answers" value={JSON.stringify(answers)}/>
    {review ? <>
      <h2 ref={reviewHeading} tabIndex={-1}>Review your {stage === "short" ? "interest" : "application"}</h2>
      {visible.length ? <dl className="nj-detail">{visible.map(f =>
        <div key={f.key}><dt>{f.label}</dt><dd>{String(answers[f.key] ?? "Not provided")}</dd></div>)}</dl>
        : <p>Your account and selected job will be recorded.{stage === "short" && " Orientation is an invitation, not an offer."}</p>}
      <Checkbox name="acceptApplicationTerms" value="accepted" isRequired>I accept the application terms and consent to review of these answers.</Checkbox>
      <Button type="button" className="button button-secondary" isDisabled={pending} onClick={() => setReview(false)}>
        <ArrowLeft size={16}/>Back to questions
      </Button>
    </> : <>
      {visible.length ? <div className="nj-guidance-modes" role="group" aria-label="Application question view">
        <Button type="button" isDisabled={pending} aria-pressed={guided} onClick={() => setGuided(true)}><MessagesSquare size={16}/>Guided</Button>
        <Button type="button" isDisabled={pending} aria-pressed={!guided} onClick={() => setGuided(false)}><ListChecks size={16}/>All questions</Button>
      </div> : <p>This step uses your profile details. Continue to review your application.</p>}
      {guided && visible.length > 0 && <h2 ref={questionHeading} tabIndex={-1} className="nj-question-heading">Question {index + 1} of {visible.length}</h2>}
      <fieldset disabled={pending || !!state.success}>{(guided ? visible.slice(index, index + 1) : visible).map(renderQuestion)}</fieldset>
      {guided && visible.length > 1 && <div className="nj-actions">
        <Button type="button" className="button button-secondary" isDisabled={pending || index === 0}
          onClick={() => { setValidationError(""); setInvalidField(""); setStep(index - 1); }}><ArrowLeft size={16}/>Previous</Button>
        {index < visible.length - 1 && <Button color="primary" type="button" className="button" isDisabled={pending} onClick={nextQuestion}>
          Next question<ArrowRight size={16}/></Button>}
      </div>}
    </>}
    {!state.success && <div className="nj-actions">
      <Button className="button button-secondary" type="submit" name="operation" value="SAVE" formNoValidate isDisabled={pending}>
        <FormPendingLabel operation="SAVE">Save {stage === "detailed" ? "answers" : "draft"}</FormPendingLabel>
      </Button>
      {review ? <Button color="primary" key="submit" className="button" type="submit" name="operation" value={submitOperation} isDisabled={pending}>
        <FormPendingLabel operation={submitOperation} pendingText="Submitting"><Send size={16}/>
          {stage === "short" ? "Request orientation" : stage === "detailed" ? "Submit detailed application" : "Submit application"}
        </FormPendingLabel>
      </Button> : (!guided || index >= visible.length - 1) && <Button color="primary" key="review" className="button" type="button"
        onClick={reviewAnswers} isDisabled={pending}>Review {stage === "short" ? "interest" : "application"}</Button>}
    </div>}
    {validationError && !invalidField && <Feedback tone="danger">{validationError}</Feedback>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    {state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </Form>;
}
