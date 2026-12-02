"use client";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";
import { participantPlanCopy } from "@client/lib/participant-language";
import { useActionState } from "react";
import { saveCandidateVision, type VisionState } from "@server/view-actions/ssr-function";
import type { PersonalVision } from "@server/services/nicejobs/candidate-vision";
import styles from "./candidate-vision.module.css";

export function VisionForm({ initial, language }: { language?: string; initial: PersonalVision | null }) {
  const copy = participantPlanCopy(language);
  const [state, action, pending] = useActionState(saveCandidateVision, {} as VisionState);
  return <Form action={action} className={styles.form} aria-busy={pending}>
    <TextField label={copy.outcome} name="outcome" defaultValue={initial?.outcome ?? ""} minLength={3} maxLength={160} isRequired />
    <TextAreaField label={copy.reason} name="reason" defaultValue={initial?.reason ?? ""} maxLength={500} />
    <TextField label={copy.nextStep} name="nextStep" defaultValue={initial?.nextStep ?? ""} minLength={3} maxLength={160} isRequired />
    <TextField label={copy.time} type="number" min={5} max={720} name="dailyMinutes" defaultValue={initial?.dailyMinutes?.toString() ?? ""} />
    <Button type="submit" color="primary" isLoading={pending}>{initial ? copy.update : copy.save}</Button>
    {state.success && <Feedback tone="success" toast>{copy.saved}</Feedback>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
  </Form>;
}
