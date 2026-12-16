"use client";

import { useActionState, useState } from "react";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { saveAdvisorTraining, type TrainingFormState } from "@server/view-actions/ssr-function";
import { pbaPracticeLesson, type LessonResource } from "@server/services/nicejobs/advisor-lesson";
import { ContentUpload } from "./content-upload";
import styles from "./advisor-training.module.css";

function Result({ state }: { state: TrainingFormState }) {
  if (state.error) return <Feedback tone="danger">{state.error}</Feedback>;
  return state.message ? <Feedback tone="success">{state.message}</Feedback> : null;
}

type DraftResource = LessonResource & { key: string };
type EditorProps = { areas: { id: string; name: string }[]; jobs: { key: string; title: string; areas: string[] }[]; base: string };

export function AdvisorLessonEditor({ areas, jobs, base, initialId }: EditorProps & { initialId: string }) {
  const [id, setId] = useState(initialId);
  return <LessonEditor key={id} id={id} areas={areas} jobs={jobs} base={base} onAnother={() => setId(crypto.randomUUID())}/>;
}

function LessonEditor({ areas, jobs, base, id, onAnother }: EditorProps & { id: string; onAnother: () => void }) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const [area, setArea] = useState(areas[0]?.id ?? "");
  const [jobKey, setJobKey] = useState("");
  const [title, setTitle] = useState(""), [instructions, setInstructions] = useState("");
  const [items, setItems] = useState<DraftResource[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  function add(resource: LessonResource) {
    setItems(current => [...current, { ...resource, key: crypto.randomUUID() }]);
  }
  function update(key: string, changes: Partial<LessonResource>) {
    setItems(current => current.map(row => row.key === key ? { ...row, ...changes } : row));
  }
  if (state.message) return <div className={styles.stack}><Result state={state}/><Button type="button" onPress={onAnother}>Create another lesson</Button></div>;
  return <Form action={action} className={styles.form}>
    <HiddenField name="id" value={id}/><HiddenField name="operation" value="publish"/>
    <HiddenField name="divisionId" value={area}/>
    <HiddenField name="jobKey" value={jobKey}/>
    <HiddenField name="resources" value={JSON.stringify(items.map(({title, kind, value}) => ({title, kind, value})))}/>
    <fieldset disabled={pending} className={styles.stack}>
      <legend>Training audience</legend>
      <ChoiceField label="Business area" value={area} onValueChange={value => { setArea(value); setJobKey(""); }} disabled={uploading || items.some(r => r.kind === "file")}
        options={areas.map(a => ({ value: a.id, label: a.name }))}/>
      <ChoiceField label="Job type" value={jobKey} onValueChange={setJobKey} required placeholder="Choose a job or general training"
        options={[{value:"general", label:"General training · everyone in this area"}, ...jobs.filter(job => job.areas.includes(area)).map(job => ({value:job.key, label:job.title}))]}/>
      <Button type="button" isDisabled={!!title || !!instructions || !!items.length || uploading} onPress={() => {
        setTitle(pbaPracticeLesson.title); setInstructions(pbaPracticeLesson.instructions);
        setItems(pbaPracticeLesson.resources.map(r => ({ ...r, key: crypto.randomUUID() })));
      }}>Use PBA example</Button>
      <TextField name="title" label="Lesson title" value={title} onValueChange={setTitle} maxLength={200} isRequired/>
      <TextAreaField name="instructions" label="Practice task (optional)" description="Add a task if participants should submit a response." value={instructions} onValueChange={setInstructions} maxLength={4000}/>
      <h3>Lesson resources</h3>
      {items.map((r, index) => <div className={styles.resource} key={r.key}>
        <TextField label={`Resource ${index + 1} title`} maxLength={160} value={r.title} onValueChange={title => update(r.key, { title })} isRequired/>
        {r.kind === "text" && <TextAreaField label="Resource text" maxLength={6000} value={r.value} onValueChange={value => update(r.key, { value })} isRequired/>}
        {r.kind === "link" && <TextField label="HTTPS resource link" type="url" placeholder="https://" value={r.value} onValueChange={value => update(r.key, { value })} isRequired/>}
        <Button type="button" size="sm" onPress={() => setItems(items.filter(row => row.key !== r.key))}>Remove resource {index + 1}</Button>
      </div>)}
      {items.length < 12 && <><div className={styles.actions}>
        <Button type="button" isDisabled={uploading} onPress={() => add({ kind: "text", title: "", value: "" })}>Add reading</Button>
        <Button type="button" isDisabled={uploading} onPress={() => add({ kind: "link", title: "", value: "" })}>Add resource link</Button>
      </div><ContentUpload key={uploadKey} realm="jobs" base={base} organizationId={area} legend="Attach a file" successMessage="File attached."
        onBusy={setUploading} onUpload={file => { add({ kind: "file", title: file.filename, value: file.id }); setUploadKey(n => n + 1); }}/></>}
      {jobKey && <p>{jobKey === "general" ? "Participants in this business area will see these resources under General training." : "Participants with this job will see these resources in My Training."}</p>}
      <SubmitButton color="primary" pending={pending} isDisabled={uploading || !items.length || !jobKey}>Publish and assign</SubmitButton>
    </fieldset>
    {state.error && <Result state={state}/>}
  </Form>;
}

export function AdvisorPracticeForm({ lessonId, attempt, lastResponse = "" }: { lessonId: string; attempt: number; lastResponse?: string }) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const [response, setResponse] = useState(lastResponse);
  return <Form action={action} className={styles.form}>
    <HiddenField name="operation" value="submit"/><HiddenField name="id" value={lessonId}/><HiddenField name="attempt" value={String(attempt)}/>
    <TextAreaField name="response" label="Your practice response" value={response} onValueChange={setResponse} maxLength={4000} isRequired/>
    <SubmitButton color="primary" pending={pending}>{attempt > 1 ? "Submit revision" : "Submit for review"}</SubmitButton>
    <Result state={state}/>
  </Form>;
}

export function AdvisorReviewForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const [feedback, setFeedback] = useState("");
  return <Form action={action} className={styles.form}>
    <HiddenField name="operation" value="review"/><HiddenField name="id" value={id}/>
    <TextAreaField name="feedback" label="Feedback for the participant" value={feedback} onValueChange={setFeedback} maxLength={2000} isRequired/>
    <div className={styles.actions}>
      <SubmitButton name="decision" value="COMPLETE" color="primary" pending={pending}>Mark complete</SubmitButton>
      <SubmitButton name="decision" value="REVISION" pending={pending}>Request revision</SubmitButton>
    </div><Result state={state}/>
  </Form>;
}
