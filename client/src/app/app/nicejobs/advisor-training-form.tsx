"use client";

import { useActionState, useState } from "react";
import { BookOpen, ChevronDown, FileText, Link2, Paperclip, Send, Trash2, UsersRound } from "lucide-react";
import { isHttpsResource } from "@server/services/security/urls";
import { Form } from "@client/components/ui/form";
import { NativeSelect, TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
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
type JourneyLevel = { divisionId: string; jobKey: string; position: number; title: string };
type EditorProps = { initialJobKey?: string; fixedLevel?: number; levels: JourneyLevel[]; areas: { id: string; name: string }[]; jobs: { key: string; title: string; areas: string[] }[]; base: string };

export function AdvisorLessonEditor({ areas, jobs, base, initialId, levels, initialJobKey, fixedLevel }: EditorProps & { initialId: string }) {
  const [id, setId] = useState(initialId);
  const [lastArea, setLastArea] = useState<string>();
  const [added, setAdded] = useState<JourneyLevel[]>([]);
  const localLevels = added.filter(item => !levels.some(level =>
    level.divisionId === item.divisionId && level.jobKey === item.jobKey && level.position === item.position));
  return <LessonEditor key={id} id={id} initialJobKey={initialJobKey} fixedLevel={fixedLevel} initialArea={lastArea} levels={[...levels, ...localLevels]}
    areas={areas} jobs={jobs} base={base} onAnother={(area, level) => {
    if (fixedLevel) setLastArea(area);
    if (level) setAdded(current => [...current, level]);
    setId(crypto.randomUUID());
  }}/>;
}

function LessonEditor({ areas, jobs, base, levels, id, onAnother, initialJobKey, fixedLevel, initialArea }: EditorProps & {
  id: string; initialArea?: string; onAnother: (area: string, level?: JourneyLevel) => void;
}) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const initialJob = jobs.find(job => job.key === initialJobKey);
  const [area, setArea] = useState(initialArea ?? areas.find(area => initialJob?.areas.includes(area.id))?.id ?? areas[0]?.id ?? "");
  const [jobKey, setJobKey] = useState(initialJob?.key ?? "");
  const [level, setLevel] = useState("");
  const [newPosition, setNewPosition] = useState(0);
  const [levelTitle, setLevelTitle] = useState("");
  const jobLevels = levels.filter(item => item.divisionId === area && item.jobKey === jobKey);
  const nextPosition = Math.max(0, ...jobLevels.map(item => item.position)) + 1;
  const position = fixedLevel ?? (level === "new" ? newPosition : Number(level));
  const selectedLevel = jobLevels.find(item => item.position === position);
  const creatingLevel = fixedLevel ? !selectedLevel : level === "new";
  function chooseJob(key: string) {
    setJobKey(key);
    setLevel("");
    setLevelTitle("");
  }
  const [title, setTitle] = useState(""), [instructions, setInstructions] = useState("");
  const [items, setItems] = useState<DraftResource[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const [fileSelected, setFileSelected] = useState(false);
  const hasAttachment = items.some(item => item.kind === "file");
  const resourceLimit = 12;
  const incompleteResource = items.findIndex(item => !item.title.trim() || !item.value.trim());
  const invalidLink = items.findIndex(item => item.kind === "link" && !isHttpsResource(item.value.trim()));
  let publishHint = "";
  if (uploading) publishHint = "Wait for the file to finish uploading.";
  else if (fileSelected) publishHint = "Upload or clear the selected file before publishing.";
  else if (!title.trim()) publishHint = "Enter a lesson title.";
  else if (!jobKey) publishHint = "Choose a job type for this lesson.";
  else if (creatingLevel && !levelTitle.trim()) publishHint = "Name the new journey level.";
  else if (!items.length) publishHint = "Add at least one lesson resource.";
  else if (incompleteResource >= 0) publishHint = `Complete resource ${incompleteResource + 1} before publishing.`;
  else if (invalidLink >= 0) publishHint = `Use an HTTPS link for resource ${invalidLink + 1}.`;

  function resetFile() {
    setFileSelected(false);
    setUploadKey(previous => previous + 1);
  }

  function add(resource: LessonResource) {
    setItems(current => [...current, { ...resource, key: crypto.randomUUID() }]);
  }
  function update(key: string, changes: Partial<LessonResource>) {
    setItems(current => current.map(row => row.key === key ? { ...row, ...changes } : row));
  }
  if (state.message) return <div className={styles.stack}><Result state={state}/><Button type="button" onPress={() => onAnother(area, creatingLevel ? { divisionId: area, jobKey, position, title: levelTitle.trim() } : undefined)}>Create another lesson</Button></div>;
  return <Form action={action} className={styles.editor} onSubmit={event => { if (publishHint || pending) event.preventDefault(); }}>
    <HiddenField name="id" value={id}/><HiddenField name="operation" value="publish"/>
    <HiddenField name="divisionId" value={area}/><HiddenField name="jobKey" value={jobKey}/>
    {position > 0 && <HiddenField name="journeyLevel" value={String(position)}/>}
    <HiddenField name="resources" value={JSON.stringify(items.map(({title, kind, value}) => ({title, kind, value})))}/>
    <fieldset disabled={pending} className={styles.editorFields}>
      <legend className="sr-only">Lesson editor</legend>
      <div className={styles.editorGrid}>
        <section className={styles.editorCard} aria-labelledby="lesson-details">
          <header className={styles.cardHeader}>
            <h2 id="lesson-details"><BookOpen aria-hidden="true"/>Lesson details</h2>
            <Button type="button" variant="light" size="sm" className={styles.example} isDisabled={!!title || !!instructions || !!items.length || fileSelected || uploading} onPress={() => {
              setTitle(pbaPracticeLesson.title); setInstructions(pbaPracticeLesson.instructions);
              setItems(pbaPracticeLesson.resources.map(r => ({ ...r, key: crypto.randomUUID() })));
            }}>Use PBA example</Button>
          </header>
          <TextField name="title" label="Lesson title" value={title} onValueChange={setTitle} maxLength={200} isRequired/>
          <TextAreaField name="instructions" label="Practice task (optional)" description="Add a task if participants should submit a response." value={instructions} onValueChange={setInstructions} minRows={2} maxLength={4000}/>
        </section>
        <section className={styles.editorCard} aria-labelledby="lesson-audience">
          <header className={styles.cardHeader}><h2 id="lesson-audience"><UsersRound aria-hidden="true"/>Training audience</h2></header>
          {fixedLevel ? <>
            {areas.length > 1 ? <ChoiceField label="Business area" value={area}
              options={areas.map(item => ({ value: item.id, label: item.name }))} disabled={fileSelected || uploading || hasAttachment}
              onValueChange={value => { setArea(value); setLevelTitle(""); }}/> : <p>{areas[0]?.name}</p>}
            <strong>Level {position}{selectedLevel && " · " + selectedLevel.title}</strong>
            <p className={styles.hint}>Participants who join {initialJob?.title} in this business area can open this lesson in their job journey.</p>
          </> : <><label className={styles.selectField}>Business area
            <span><NativeSelect value={area} onChange={event => { setArea(event.target.value); chooseJob(""); }} disabled={fileSelected || uploading || hasAttachment}>
              {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </NativeSelect><ChevronDown aria-hidden="true"/></span>
          </label>
          <label className={styles.selectField}><span>Job type <b aria-hidden="true">*</b></span>
            <span><NativeSelect required value={jobKey} onChange={event => chooseJob(event.target.value)}>
              <option value="" disabled>Choose a job or general training</option>
              <option value="general">General training · everyone in this area</option>
              {jobs.filter(job => job.areas.includes(area)).map(job => <option key={job.key} value={job.key}>{job.title}</option>)}
            </NativeSelect><ChevronDown aria-hidden="true"/></span>
          </label>
          {jobKey && jobKey !== "general" && <>
            <label className={styles.selectField}>Job journey level
              <span><NativeSelect value={level} onChange={event => { setLevel(event.target.value); if (event.target.value === "new") setNewPosition(nextPosition); }}>
                <option value="">My Training only</option>
                {jobLevels.slice().sort((a, b) => a.position - b.position).map(item => <option key={item.position} value={item.position}>Level {item.position} · {item.title}</option>)}
                <option value="new">Add level {nextPosition}</option>
              </NativeSelect><ChevronDown aria-hidden="true"/></span>
            </label>
          </>}</>}
          {creatingLevel && <TextField name="newLevelTitle" label={`Level ${position} name`} value={levelTitle} onValueChange={setLevelTitle} maxLength={100} isRequired/>}
          {hasAttachment && <p className={styles.hint}>Remove attached files to change the business area.</p>}
          {!hasAttachment && fileSelected && <p className={styles.hint}>Clear the selected file to change the business area.</p>}
          {!fixedLevel && jobKey && <p className={styles.hint}>{jobKey === "general" ? "Everyone in this area will see the lesson under General training." : position ? "Joined participants will see this lesson and its resources in this job’s journey." : "Choose a level to add this lesson to the job’s opportunity journey."}</p>}
        </section>
        <section className={styles.materials} aria-labelledby="lesson-resources">
          <header className={styles.cardHeader}>
            <h2 id="lesson-resources"><Paperclip aria-hidden="true"/>Lesson resources</h2>
            <span className={styles.count} aria-live="polite">{items.length} of {resourceLimit} added</span>
          </header>
          {items.length < resourceLimit && <>
            <ContentUpload key={uploadKey} dropzone realm="jobs" base={base} organizationId={area} legend="Attach a file" successMessage="File attached."
              onBusy={setUploading} onSelected={file => setFileSelected(Boolean(file))} onUpload={file => {
                add({ kind: "file", title: file.filename.slice(0, 160), value: file.id }); resetFile();
              }}/>
            <div className={styles.actions}>
              {fileSelected && !uploading && <Button type="button" variant="light" onPress={resetFile}>Clear selection</Button>}
              <Button type="button" variant="bordered" className={styles.resourceAction} isDisabled={uploading || fileSelected}
                onPress={() => add({ kind: "text", title: "", value: "" })}><FileText size={16} aria-hidden="true"/>Add reading</Button>
              <Button type="button" variant="bordered" className={styles.resourceAction} isDisabled={uploading || fileSelected}
                onPress={() => add({ kind: "link", title: "", value: "" })}><Link2 size={16} aria-hidden="true"/>Add resource link</Button>
            </div>
          </>}
          {items.map((r, index) => <div className={styles.resourceRow} key={r.key}>
            <div className={styles.resourceHeader}>
              <strong>{r.kind === "file" ? "Attached file" : r.kind === "text" ? "Reading" : "Resource link"}</strong>
              <Button type="button" variant="light" isIconOnly aria-label={`Remove resource ${index + 1}`} onPress={() => setItems(current => current.filter(row => row.key !== r.key))}><Trash2 size={16} aria-hidden="true"/></Button>
            </div>
            <TextField label={`Resource ${index + 1} title`} maxLength={160} value={r.title} onValueChange={title => update(r.key, { title })} isRequired/>
            {r.kind === "text" && <TextAreaField label="Resource text" maxLength={6000} value={r.value} onValueChange={value => update(r.key, { value })} isRequired/>}
            {r.kind === "link" && <TextField label="HTTPS resource link" type="url" placeholder="https://" maxLength={2048} value={r.value} onValueChange={value => update(r.key, { value })} isRequired/>}
          </div>)}
        </section>
      </div>
      {state.error && <Result state={state}/>}
      <footer className={styles.publishBar}>
        <p id="lesson-publish-hint" role="status">{publishHint || "Ready to assign to the selected audience."}</p>
        <SubmitButton color="primary" pending={pending} pendingLabel="Publishing…" isDisabled={!!publishHint} aria-describedby="lesson-publish-hint">
          <Send size={16} aria-hidden="true"/>Publish and assign
        </SubmitButton>
      </footer>
    </fieldset>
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
