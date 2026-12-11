"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Anchor } from "@client/components/ui/navigation";
import { ChoiceField } from "@client/components/ui/choice-field";
import { dailyAvailabilityLabel, dailyHoursInput, hoursFromMinutes, minutesFromHours } from "@client/lib/daily-availability";
import { NativeCheckbox, TextField, TextAreaField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Button, Radio, RadioGroup } from "@client/components/ui/primitives";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";
import type { AboutYou } from "@server/services/nicejobs/candidate-about-you";
import { saveAboutYou, type AboutYouActionState } from "@server/view-actions/ssr-function";
import styles from "./about-you.module.css";

const labels: Record<AboutYou, string> = {
  STUDENT: "Student",
  LOOKING_FOR_WORK: "Looking for work",
  CURRENTLY_EMPLOYED: "Currently employed",
  HOMEMAKER: "Homemaker",
  SELF_EMPLOYED: "Self-employed",
  OTHER: "Other"
};

const educationOptions = [
  "Below Class 10",
  "Class 10",
  "Class 12",
  "Diploma or ITI",
  "Bachelor’s degree",
  "Master’s degree",
  "Doctorate",
  "Other"
].map(label => ({ label }));

export function AboutYouForm({ initial, mode, options, base = "", saved, returnApplication, revision }: { initial: AboutYou | null; mode: "ONBOARDING" | "PROFILE" | "REGISTRATION"; revision?: number; options: readonly AboutYou[]; base?: string; returnApplication?: string; saved?: Partial<Record<"age" | "education" | "location" | "minutes" | "experience", string>> | ReturnType<typeof journeyProfile>["applicant"] }) {
  const [state, action, pending] = useActionState(saveAboutYou, {} as AboutYouActionState);
  const [selected, setSelected] = useState<AboutYou | "">(initial ?? "");
  const [step, setStep] = useState(0);
  const [editingReview, setEditingReview] = useState(false);
  const legend = useRef<HTMLLegendElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) legend.current?.focus();
    previousStep.current = step;
  }, [step]);
  const consentId = useId();
  const savedEducation = saved?.education;
  const qualifications = savedEducation && !educationOptions.some(option => option.label === savedEducation)
    ? [...educationOptions, { label: savedEducation }]
    : educationOptions;
  const [hours, setHours] = useState(() => hoursFromMinutes(saved?.minutes));
  const minutes = minutesFromHours(hours);
  const [answers, setAnswers] = useState({ age: String(saved?.age ?? ""), education: saved?.education ?? "", location: saved?.location ?? "", experience: saved?.experience ?? "", consent: "" });
  const update = (key: keyof typeof answers, value: string) => setAnswers(previous => ({ ...previous, [key]: value }));
  const onboarding = mode !== "PROFILE";
  const questions = [onboarding ? "What best describes you?" : "Your current situation", "How old are you?", "What is your education level?", "Where are you based?", "How many hours can you set aside each day?", "Do you have relevant experience?", "Review your answers"];
  const reviewStep = questions.length - 1;
  const last = !onboarding || step === reviewStep;
  return <Form action={action} className={onboarding ? styles.form : `${styles.form} ${styles.profileForm}`} aria-busy={pending} onResetCapture={event => {
    // Saving a draft should keep the current answers in the form.
    if (mode === "REGISTRATION") {
      event.preventDefault();
      event.stopPropagation();
    }
  }} onSubmit={event => {
    if (((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "draft") return;
    if (!last) {
      event.preventDefault();
      setStep(editingReview ? reviewStep : step + 1);
      setEditingReview(false);
    }
  }}>
    {onboarding && returnApplication && <HiddenField name="returnApplication" value={returnApplication}/>}
    {mode === "REGISTRATION" && <HiddenField name="revision" value={String(state.revision ?? revision)}/>}
    <HiddenField name="mode" value={mode}/>
    <HiddenField name="aboutYou" value={selected}/>
    {onboarding && <><div className={styles.progress}>
      <span>Application profile</span><span>Step {step + 1} of {questions.length}</span>
      <progress aria-label="Application profile step" value={step + 1} max={questions.length}/>
    </div>
      <HiddenField name="minutes" value={minutes}/>
      {Object.entries(answers).map(([key, value]) => <HiddenField key={key} name={key} value={value}/>)}</>}
    <fieldset disabled={pending} key={step}>
      <legend ref={legend} tabIndex={-1}>{questions[step]}</legend>
      {step === 0 && <RadioGroup aria-label={questions[0]} name="situation" value={selected || null} isRequired isDisabled={pending}
        classNames={{ wrapper: styles.options }} onValueChange={value => setSelected(options.find(option => option === value) ?? "")}>
        {options.map(option => <Radio key={option} value={option} className={styles.option}>{labels[option]}</Radio>)}
      </RadioGroup>}
      {step === 1 && <TextField label="Age in years" type="number" min={1} max={120} isRequired value={answers.age} onValueChange={v => update("age", v)}/>}
      {step === 2 && <ChoiceField label="Education or qualification" placeholder="Select your education level"
        options={qualifications} required disabled={pending} value={answers.education} onValueChange={v => update("education", v)}/>}
      {step === 3 && <TextField label="City or district" maxLength={160} isRequired value={answers.location} onValueChange={v => update("location", v)}/>}
      {step === 4 && <TextField label="Hours per day" {...dailyHoursInput} isRequired value={hours} onValueChange={setHours}/>}
      {step === 5 && <TextAreaField label="Experience (optional)" maxLength={800} value={answers.experience} onValueChange={v => update("experience", v)}/>}
      {step === 6 && <>
        <dl className={styles.summary}>
          {[
            ["Current situation", labels[selected as AboutYou]], ["Age", answers.age],
            ["Education", answers.education], ["Location", answers.location],
            ["Daily availability", dailyAvailabilityLabel(minutes)], ["Experience", answers.experience || "None provided"]
          ].map(([label, value], index) => <div key={label}>
            <dt>{label}</dt><dd>{value}</dd>
            <dd className={styles.edit}><Button type="button" variant="light" aria-label={"Edit " + label.toLowerCase()}
              onPress={() => { setEditingReview(true); setStep(index); }}>Edit</Button></dd>
          </div>)}
        </dl>
        <div className={styles.consent}>
          <label className={styles.consentLabel} htmlFor={consentId}>
            <NativeCheckbox id={consentId} required
              checked={answers.consent === "accepted"}
              onChange={event => update("consent", event.currentTarget.checked ? "accepted" : "")} />
            I accept the privacy policy and application terms.
          </label>
          <div className={styles.policies}>
            <Anchor href={base + "/privacy"} target="_blank">Privacy policy</Anchor>
            <Anchor href={base + "/terms"} target="_blank">Application terms</Anchor>
          </div>
        </div>
      </>}
      <div className={styles.actions}>
        {step > 0 && !editingReview && <Button type="button" variant="light" onPress={() => setStep(step - 1)}>Back</Button>}
        <SubmitButton color="primary" className={styles.continue} pending={pending} pendingLabel="Saving…" isDisabled={!selected || (onboarding && last && !answers.consent)} endContent={onboarding ? <ArrowRight size={18} aria-hidden="true"/> : undefined}>{editingReview ? "Return to review" : !last ? "Continue" : mode === "REGISTRATION" ? "Submit application" : onboarding ? "Save application profile" : "Save changes"}</SubmitButton>
        {mode === "REGISTRATION" && <Button type="submit" variant="light" name="intent" value="draft" formNoValidate>Save draft</Button>}
      </div>
    </fieldset>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    {state.message && <Feedback tone="success" toast>{state.message}</Feedback>}
  </Form>;
}
