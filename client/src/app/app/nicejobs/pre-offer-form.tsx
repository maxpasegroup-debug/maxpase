"use client";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { ChoiceField } from "@client/components/ui/choice-field";
import { NativeCheckbox, NativeSelect, TextAreaField, TextField } from "@client/components/ui/form-fields";
import { Button, Radio, RadioGroup } from "@client/components/ui/primitives";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { PendingLabel } from "@client/components/ui/pending-label";
import { useActionState, useId, useRef, useState } from "react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import type { FormConfiguration } from "@server/services/nicejobs/application-configuration";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import styles from "./pre-offer-form.module.css";

function OrientationQuestion({ field }: { field: FormConfiguration["fields"][number] }) {
  const id = useId();
  const caption = <>{field.label}{!field.required && <small> (optional)</small>}</>;
  if (field.type === "BOOLEAN") {
    return <div className={styles.question}><span id={id}>{caption}</span>
      <RadioGroup aria-labelledby={id} name={field.key} orientation="horizontal" isRequired={field.required} className={styles.answers}>
        <Radio className="m-0" value="true">Yes</Radio><Radio className="m-0" value="false">No</Radio>
      </RadioGroup>
    </div>;
  }
  if (field.type === "MULTI_SELECT") {
    return <div className={styles.question}><span>{caption}</span>
      <ChoiceField multiple name={field.key} aria-label={field.label} placeholder="Choose all that apply"
        required={field.required} options={(field.options ?? []).map(label => ({ label }))}/>
    </div>;
  }
  const props = { id, name: field.key, required: field.required };
  return <div className={styles.question}><label htmlFor={id}>{caption}</label>
    {field.type === "SELECT" ? <NativeSelect {...props} defaultValue="">
      <option value="">Choose an answer</option>{field.options?.map(option => <option key={option}>{option}</option>)}</NativeSelect>
      : field.type === "TEXTAREA" ? <TextAreaField {...props} aria-label={field.label} minRows={3} maxLength={4000}/>
      : <TextField {...props} aria-label={field.label} type={field.type === "NUMBER" ? "number" : field.type === "DATE" ? "date" : field.type === "PHONE" ? "tel" : field.type === "EMAIL" ? "email" : "text"}
        step={field.type === "NUMBER" ? "any" : undefined} maxLength={field.type === "DOCUMENT_REFERENCE" ? 200 : 500}/>}
  </div>;
}

export function PreOfferForm({ realm, reference, detail }: { realm: string; reference: string; detail: { revision: number; fingerprint: string; passed: boolean; accepted: boolean; actionable: boolean; form: FormConfiguration; policies: { key: string; title: string; version: string; text: string }[]; videoUrl: string; videoTitle: string; videoVersion: string; attempts: number; maxAttempts: number } }) {
  const [ended, setEnded] = useState(false);
  const [showQuestions, setShowQuestions] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const quizHeading = useRef<HTMLHeadingElement>(null);
  function switchStep(questions: boolean) {
    videoRef.current?.pause();
    setShowQuestions(questions);
    requestAnimationFrame(() => (questions ? quizHeading.current : videoRef.current)?.focus());
  }
  const [videoFailed, setVideoFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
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
  const canRespond = detail.actionable && !detail.accepted && (detail.passed || detail.attempts < detail.maxAttempts);
  const step = detail.passed ? 2 : showQuestions ? 1 : 0;
  const video = <figure className={styles.video}>
    <video ref={videoRef} key={detail.videoUrl + loadAttempt} controls playsInline preload="metadata" src={detail.videoUrl}
      onEnded={() => setEnded(true)} onError={() => setVideoFailed(true)} aria-label={detail.videoTitle}/>
    <figcaption>{detail.videoTitle}{detail.passed && <small>Version {detail.videoVersion}</small>}</figcaption>
    {videoFailed && <div role="status" className={styles.retry}><p>The video couldn’t load.</p>
      <Button type="button" size="sm" variant="flat" onPress={() => { setVideoFailed(false); setLoadAttempt(value => value + 1); }}>Retry video</Button></div>}
  </figure>;

  return <section className={styles.orientation} aria-label="Orientation and policies">
    {!detail.accepted && <ol className={styles.steps} aria-label="Orientation progress">
      {["Watch video", "Answer questions", "Review policies"].map((label, index) =>
        <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step || undefined}>
          <span aria-hidden="true">{index < step ? <Check size={14}/> : index + 1}</span>{label}
        </li>)}
    </ol>}
    {!detail.passed && <div className={styles.watch} hidden={showQuestions}>
      {video}
      {canRespond && <div className={styles.continueRow}>
        <p role="status">{ended ? "Video complete. You can start the questions." : "Watch to the end to unlock the questions."}</p>
        <Button type="button" className={styles.submit} color="primary" isDisabled={!ended} onPress={() => switchStep(true)}>
          Continue to questions<ArrowRight size={16} aria-hidden="true"/>
        </Button>
      </div>}
    </div>}
    {detail.passed && <>
      <p className={styles.complete}><Check size={17} aria-hidden="true"/>Orientation completed</p>
      {detail.policies.map(policy => <section key={policy.key} className={styles.policy}>
        <h3>{policy.title}</h3><small>Version {policy.version}</small><p>{policy.text}</p>
      </section>)}
    </>}
    {detail.accepted && <Feedback tone="success">Current policies acknowledged</Feedback>}
    {!detail.passed && detail.attempts >= detail.maxAttempts && <Feedback>You’ve used all {detail.maxAttempts} attempts for this orientation.</Feedback>}
    {canRespond && <div hidden={!detail.passed && !showQuestions}>
      <Form action={action} className={styles.checkForm}><fieldset disabled={pending || !!state.success}>
        {!detail.passed && <>
          <div className={styles.checkHeading}>
            <h3 ref={quizHeading} tabIndex={-1}>Orientation questions</h3>
            <p>{detail.attempts > 0 ? `${detail.attempts} of ${detail.maxAttempts} attempts used.` : `You have ${detail.maxAttempts} ${detail.maxAttempts === 1 ? "attempt" : "attempts"}.`}</p>
          </div>
          {detail.form.fields.map(field => <OrientationQuestion key={field.key} field={field}/>)}
        </>}
        <label className={styles.acknowledgement}><span className={styles.confirmationLine}><NativeCheckbox value="on" name="acknowledged" required/>
          <span>{detail.passed ? "I have read and agree to all policy versions shown above." : "I watched the video and answered these questions myself."}</span>
        </span></label>
        <div className={styles.formActions}>
          {!detail.passed && <Button type="button" variant="light" onPress={() => switchStep(false)}><ArrowLeft size={16} aria-hidden="true"/>Back to video</Button>}
          <Button color="primary" className={styles.submit} isDisabled={pending || !!state.success || (!detail.passed && !ended)} type="submit">
            {pending ? <PendingLabel/> : <Check size={16} aria-hidden="true"/>}{detail.passed ? "Agree to policies" : "Submit orientation check"}
          </Button>
        </div>
      </fieldset>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</Form>
    </div>}
    {detail.passed && <NativeDisclosure title="Replay orientation video">{video}</NativeDisclosure>}
  </section>;
}
