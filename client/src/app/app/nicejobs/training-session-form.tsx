"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Pencil } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Feedback } from "@client/components/ui/feedback";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { saveTrainingSession, type TrainingSessionFormState } from "@server/view-actions/ssr-function";
import { timezoneOptions } from "@client/lib/timezone";
import styles from "./training-sessions.module.css";

export type TrainingSessionDraft = {
  id?: string; revision?: number; divisionId: string; title: string;
  description: string | null; facilitator: string | null; startDate: string; startTime: string;
  endDate: string; endTime: string; timezone: string; location: string | null;
  joinUrl: string | null; capacity: number | null;
};

type Props = {
  areas: { id: string; name: string }[];
  posting: { versionId: string; jobKey: string; title: string };
  initial?: TrainingSessionDraft;
  returnHref: string;
};

function Result({ state }: { state: TrainingSessionFormState }) {
  if (state.error) return <Feedback tone="danger">{state.error}</Feedback>;
  return state.message ? <Feedback tone="success">{state.message}</Feedback> : null;
}

export function TrainingSessionCancel({ id, revision, posting }: { id: string; revision: number; posting: Props["posting"] }) {
  const [state, action, pending] = useActionState(saveTrainingSession, {});
  return <Form action={action} className={styles.cancelForm}>
    <SessionLevel posting={posting}/>
    <HiddenField name="operation" value="cancel"/><HiddenField name="id" value={id}/><HiddenField name="revision" value={String(revision)}/>
    <SubmitButton pending={pending} className={styles.dangerButton}>Cancel session</SubmitButton>
    <Result state={state}/>
  </Form>;
}

function SessionLevel({ posting }: Pick<Props, "posting">) {
  return <><HiddenField name="versionId" value={posting.versionId}/><HiddenField name="jobKey" value={posting.jobKey}/></>;
}

export function TrainingSessionForm({ areas, initial, returnHref, posting }: Props) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous: TrainingSessionFormState, form: FormData) => {
    const result = await saveTrainingSession(previous, form);
    if (result.message) {
      router.replace(returnHref, { scroll: false });
      router.refresh();
    }
    return result;
  }, {});
  const editing = !!initial?.id;
  return <section className={styles.formCard} aria-labelledby="training-session-form-heading">
    <header className={styles.formHead}>
      <span className={styles.formIcon} aria-hidden="true">{editing ? <Pencil size={20}/> : <CalendarPlus size={20}/>}</span>
      <div><h2 id="training-session-form-heading">{editing ? "Edit training session" : "Schedule a training session"}</h2>
        <p>{editing ? "Update the session details participants see in their job level." : "Set a time and place for participants to meet."}</p></div>
    </header>
    <Form action={action} className={styles.form}>
      <HiddenField name="operation" value={editing ? "update" : "create"}/>
      {editing && <><HiddenField name="id" value={initial!.id!}/><HiddenField name="revision" value={String(initial!.revision ?? 0)}/></>}
      <fieldset disabled={pending} className={styles.fields}>
        <legend className={styles.legend}>Session details</legend>
        <ChoiceField name="divisionId" label="Business area" defaultValue={initial?.divisionId ?? areas[0]?.id}
          options={areas.map(area => ({ value: area.id, label: area.name }))} required/>
        <SessionLevel posting={posting}/>
        <p>Job level · <strong>{posting.title}</strong></p>
        <TextField name="title" label="Session title" defaultValue={initial?.title ?? ""} isRequired maxLength={200}/>
        <TextAreaField name="description" label="What participants will do" defaultValue={initial?.description ?? ""} maxLength={4000} minRows={3}/>
        <TextField name="facilitator" label="Facilitator" defaultValue={initial?.facilitator ?? ""} maxLength={160} description="Name or team leading the session."/>
      </fieldset>
      <fieldset disabled={pending} className={styles.fields}>
        <legend className={styles.legend}>When</legend>
        <div className={styles.pair}>
          <TextField name="startDate" type="date" label="Start date" defaultValue={initial?.startDate ?? new Date().toISOString().slice(0, 10)} isRequired/>
          <TextField name="startTime" type="time" label="Start time" defaultValue={initial?.startTime ?? "10:00"} isRequired/>
        </div>
        <div className={styles.pair}>
          <TextField name="endDate" type="date" label="End date" defaultValue={initial?.endDate ?? new Date().toISOString().slice(0, 10)} isRequired/>
          <TextField name="endTime" type="time" label="End time" defaultValue={initial?.endTime ?? "11:00"} isRequired/>
        </div>
        <ChoiceField name="timezone" label="Session timezone" defaultValue={initial?.timezone ?? "Asia/Kolkata"} required
          options={timezoneOptions}/>
      </fieldset>
      <fieldset disabled={pending} className={styles.fields}>
        <legend className={styles.legend}>Where and how many</legend>
        <TextField name="location" label="Venue or room" defaultValue={initial?.location ?? ""} maxLength={300} description="Use this for an in-person session."/>
        <TextField name="joinUrl" type="url" label="Online join link" defaultValue={initial?.joinUrl ?? ""} maxLength={2048} description="Optional HTTPS meeting link."/>
        <TextField name="capacity" type="number" min={1} max={100000} label="Participant capacity" defaultValue={initial?.capacity ?? ""} description="Leave blank when there is no limit."/>
      </fieldset>
      <div className={styles.actions}>
        <SubmitButton color="primary" pending={pending} isDisabled={!areas.length || !!state.message}>{editing ? "Save session" : "Schedule session"}</SubmitButton>
        <Link className={styles.secondary} href={returnHref}>Cancel</Link>
      </div>
      <Result state={state}/>
    </Form>
  </section>;
}
