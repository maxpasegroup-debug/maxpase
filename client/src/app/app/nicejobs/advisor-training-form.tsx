"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronDown, FileAudio, FileImage, FileText, FileVideo, Link2, Paperclip, Plus, Send, Trash2, UsersRound } from "lucide-react";
import { isHttpsResource } from "@server/services/security/urls";
import { Form } from "@client/components/ui/form";
import { NativeCheckbox, NativeFileInput, NativeSelect, TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { saveAdvisorTraining, type TrainingFormState } from "@server/view-actions/ssr-function";
import { formatPracticeTasks, orderedFormats, pbaPracticeLesson, practiceLimit, submissionFormats, submissionTypes, type SubmissionType, type PracticeTask, type LessonResource } from "@server/services/nicejobs/advisor-lesson";
import { ContentUpload, useContentUpload } from "./content-upload";
import { MAX_CONTENT_BYTES, MAX_CONTENT_MB } from "@server/services/nicejobs/content-limits";
import styles from "./advisor-training.module.css";

function Result({ state }: { state: TrainingFormState }) {
  if (state.error) return <Feedback tone="danger">{state.error}</Feedback>;
  return state.message ? <Feedback tone="success">{state.message}</Feedback> : null;
}

type DraftResource = LessonResource & { key: string };
type JourneyLevel = { divisionId: string; jobKey: string; position: number; title: string };
type PublishedContent = { title?: string; materialIds?: string[]; revision: string; tasks: PracticeTask[]; resources: LessonResource[] };
type EditorProps = { editing?: PublishedContent; initialJobKey?: string; fixedLevel?: number; jobLesson?: boolean; levels: JourneyLevel[]; areas: { id: string; name: string }[]; jobs: { key: string; title: string; areas: string[]; materials?: { id: string; title: string; kind: string }[] }[]; base: string };

export function AdvisorLessonEditor({ editing, areas, jobs, base, initialId, levels, initialJobKey, fixedLevel, jobLesson }: EditorProps & { initialId: string }) {
  const [id, setId] = useState(initialId);
  const [lastArea, setLastArea] = useState<string>();
  const [added, setAdded] = useState<JourneyLevel[]>([]);
  const localLevels = added.filter(item => !levels.some(level =>
    level.divisionId === item.divisionId && level.jobKey === item.jobKey && level.position === item.position));
  return <LessonEditor key={id} id={id} editing={editing} initialJobKey={initialJobKey} fixedLevel={fixedLevel} jobLesson={jobLesson} initialArea={lastArea} levels={[...levels, ...localLevels]}
    areas={areas} jobs={jobs} base={base} onAnother={(area, level) => {
    if (fixedLevel || jobLesson) setLastArea(area);
    if (level) setAdded(current => [...current, level]);
    setId(crypto.randomUUID());
  }}/>;
}

function LessonEditor({ editing, areas, jobs, base, levels, id, onAnother, initialJobKey, fixedLevel, initialArea, jobLesson }: EditorProps & {
  id: string; initialArea?: string; onAnother: (area: string, level?: JourneyLevel) => void;
}) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const initialJob = jobs.find(job => job.key === initialJobKey);
  const [area, setArea] = useState(initialArea ?? areas.find(area => initialJob?.areas.includes(area.id))?.id ?? areas[0]?.id ?? "");
  const [jobKey, setJobKey] = useState(initialJob?.key ?? (initialJobKey === "general" ? "general" : ""));
  const [level, setLevel] = useState("");
  const [newPosition, setNewPosition] = useState(0);
  const [levelTitle, setLevelTitle] = useState(jobLesson ? initialJob?.title.slice(0, 100) ?? "" : "");
  const jobLevels = levels.filter(item => item.divisionId === area && item.jobKey === jobKey);
  const nextPosition = Math.max(0, ...jobLevels.map(item => item.position)) + 1;
  const position = fixedLevel ?? (level === "new" ? newPosition : Number(level));
  const selectedLevel = jobLevels.find(item => item.position === position);
  const creatingLevel = fixedLevel ? !selectedLevel : level === "new";
  function chooseJob(key: string) {
    setAttached([]);
    setJobKey(key);
    setLevel("");
    setLevelTitle("");
  }
  const [title, setTitle] = useState(editing?.title ?? "");
  const [draft, setDraft] = useState(false);
  const availableMaterials = jobs.find(job => job.key === jobKey)?.materials ?? [];
  const [attached, setAttached] = useState(editing?.materialIds ?? []);
  const selected = availableMaterials.filter(item => attached.includes(item.id));
  const [tasks, setTasks] = useState<{ key: string; id?: string; text: string; submissionTypes: SubmissionType[] }[]>(() =>
    editing?.tasks.length ? editing.tasks.map(task => ({ key: task.id, id: task.id, text: task.prompt, submissionTypes: task.submissionTypes })) : [{ key: "first", text: "", submissionTypes: ["text"] }]);
  const instructions = formatPracticeTasks(tasks.map(task => task.text));
  const missingFormats = tasks.findIndex(task => task.text.trim() && !task.submissionTypes.length);
  const [items, setItems] = useState<DraftResource[]>(() => editing?.resources.map((item, i) => ({ ...item, key: String(i) })) ?? []);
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
  else if (!editing && !jobKey) publishHint = "Choose a job type for this lesson.";
  else if (creatingLevel && !levelTitle.trim()) publishHint = "Name the new journey level.";
  else if (tasks.length > 1 && tasks.some(task => !task.text.trim())) publishHint = "Complete or remove the empty practice task.";
  else if (missingFormats >= 0) publishHint = `Choose at least one format for task ${missingFormats + 1}.`;
  else if (instructions.length > practiceLimit) publishHint = `Shorten the practice tasks by ${instructions.length - practiceLimit} characters.`;
  else if (!items.length && !instructions && !selected.length) publishHint = "Add a practice task or a lesson resource.";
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
  if (state.message && editing) return <Result state={state}/>;
  if (state.message) return <div className={styles.stack}><Result state={state}/><Button type="button" onPress={() => onAnother(area, creatingLevel ? { divisionId: area, jobKey, position, title: levelTitle.trim() } : undefined)}>Create another lesson</Button></div>;
  return <Form action={action} className={styles.editor} onSubmit={event => { if (publishHint || pending) event.preventDefault(); }}>
    <HiddenField name="id" value={id}/><HiddenField name="operation" value={editing ? "updateContent" : "publish"}/>
    {editing && initialJobKey && <HiddenField name="jobKey" value={initialJobKey}/>}
    {editing ? <HiddenField name="revision" value={editing.revision}/> :
      <><HiddenField name="divisionId" value={area}/><HiddenField name="jobKey" value={jobKey}/></>}
    <HiddenField name="tasks" value={JSON.stringify(tasks.filter(task => task.text.trim()).map(({ id, text, submissionTypes }) => ({ id, prompt: text, submissionTypes })))}/>
    {position > 0 && <HiddenField name="journeyLevel" value={String(position)}/>}
    {!editing && <HiddenField name="publication" value={draft ? "DRAFT" : "PUBLISHED"}/>}
    {selected.map(item => <HiddenField key={item.id} name="materialIds" value={item.id}/>)}
    <HiddenField name="resources" value={JSON.stringify(items.map(({title, kind, value}) => ({title, kind, value})))}/>
    <fieldset disabled={pending} className={styles.editorFields}>
      <legend className="sr-only">Lesson editor</legend>
      <div className={styles.editorGrid}>
        <section className={editing ? styles.materials : styles.editorCard} aria-labelledby="lesson-details">
          <header className={styles.cardHeader}>
            <h2 id="lesson-details"><BookOpen aria-hidden="true"/>{editing ? "Practice tasks" : "Lesson details"}</h2>
            {!editing && <Button type="button" variant="light" size="sm" className={styles.example} isDisabled={!!title || !!instructions || tasks.length > 1 || !!items.length || fileSelected || uploading} onPress={() => {
              setTitle(pbaPracticeLesson.title); setTasks([{ key: "first", text: pbaPracticeLesson.instructions, submissionTypes: ["text"] }]);
              setItems(pbaPracticeLesson.resources.map(r => ({ ...r, key: crypto.randomUUID() })));
            }}>Use PBA example</Button>}
          </header>
          <TextField name="title" label="Lesson title" value={title} onValueChange={setTitle} maxLength={200} isRequired/>
          {editing && <p className={styles.hint}>Edits apply to new responses. Existing submissions and revisions keep their original tasks.</p>}
          {tasks.map((task, index) => <div key={task.key} className={styles.taskEditor}>
            <div className={styles.taskRow}>
              <TextAreaField label={tasks.length === 1 ? "Practice task (optional)" : `Practice task ${index + 1}`}
                value={task.text} minRows={2} maxLength={practiceLimit}
                onValueChange={text => setTasks(current => current.map(row => row.key === task.key ? { ...row, text } : row))}/>
              {tasks.length > 1 && <Button type="button" isIconOnly variant="light" aria-label={`Remove practice task ${index + 1}`}
                onPress={() => setTasks(current => current.filter(row => row.key !== task.key))}><Trash2 size={16} aria-hidden="true"/></Button>}
            </div>
            <fieldset className={styles.formats} aria-label={`Allowed formats for task ${index + 1}`}>
              <legend>Allowed formats <span>Choose one or more</span></legend>
              <div className={styles.formatOptions}>
                {submissionTypes.map(type => <label key={type} className={styles.formatOption}>
                  <NativeCheckbox checked={task.submissionTypes.includes(type)} value={type} onChange={event => {
                    const checked = event.target.checked;
                    setTasks(current => current.map(row => row.key === task.key ? { ...row,
                      submissionTypes: checked ? orderedFormats([...row.submissionTypes, type]) : row.submissionTypes.filter(value => value !== type),
                    } : row));
                  }}/>
                  {submissionFormats[type].label}
                </label>)}
              </div>
            </fieldset>
            {task.submissionTypes.some(type => type !== "text") && <small className={styles.hint}>
              {task.submissionTypes.filter(type => type !== "text").map(type => submissionFormats[type].hint).join(" · ")}
            </small>}
          </div>)}
          <p className={styles.hint}>Participants can combine allowed formats and attach multiple files of each type.
            {tasks.length > 1 && ` ${instructions.length} of ${practiceLimit} characters used.`}</p>
          <div className={styles.actions}>
            <Button type="button" variant="bordered" className={styles.resourceAction} onPress={() => {
              const key = crypto.randomUUID();
              setTasks(current => [...current, { key, text: "", submissionTypes: ["text"] }]);
            }}><Plus size={16} aria-hidden="true"/>Add practice task</Button>
          </div>
        </section>
        {!editing && <section className={styles.editorCard} aria-labelledby="lesson-audience">
          <header className={styles.cardHeader}><h2 id="lesson-audience"><UsersRound aria-hidden="true"/>Training audience</h2></header>
          {fixedLevel || jobLesson ? <>
            {areas.length > 1 ? <ChoiceField label="Business area" value={area}
              options={areas.map(item => ({ value: item.id, label: item.name }))} disabled={fileSelected || uploading || hasAttachment}
              onValueChange={value => { setArea(value); if (!jobLesson) setLevelTitle(""); }}/> : <p>{areas[0]?.name}</p>}
            <strong>{jobLesson ? initialJob?.title : "Level " + position + (selectedLevel ? " · " + selectedLevel.title : "")}</strong>
            <p className={styles.hint}>This lesson and its resources appear when participants unlock {initialJob?.title}.</p>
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
                <option value="">Job lessons</option>
                {jobLevels.slice().sort((a, b) => a.position - b.position).map(item => <option key={item.position} value={item.position}>Level {item.position} · {item.title}</option>)}
                <option value="new">Add level {nextPosition}</option>
              </NativeSelect><ChevronDown aria-hidden="true"/></span>
            </label>
          </>}</>}
          {creatingLevel && jobLesson && <HiddenField name="newLevelTitle" value={levelTitle}/>}
          {creatingLevel && !jobLesson && <TextField name="newLevelTitle" label={`Level ${position} name`} value={levelTitle} onValueChange={setLevelTitle} maxLength={100} isRequired/>}
          {hasAttachment && <p className={styles.hint}>Remove attached files to change the business area.</p>}
          {!hasAttachment && fileSelected && <p className={styles.hint}>Clear the selected file to change the business area.</p>}
          {!fixedLevel && !jobLesson && jobKey && <p className={styles.hint}>{jobKey === "general" ? "This shared lesson appears in unlocked jobs for participants in this area." : position ? "Participants can open this lesson and its resources inside the job level." : "This lesson appears in the selected job as soon as it is unlocked."}</p>}
        </section>}
        <section className={styles.materials} aria-labelledby="lesson-resources">
          <header className={styles.cardHeader}>
            <h2 id="lesson-resources"><Paperclip aria-hidden="true"/>Lesson resources</h2>
            <span className={styles.count} aria-live="polite">{items.length} of {resourceLimit} added</span>
          </header>
          {availableMaterials.length > 0 && <fieldset className={styles.formats}>
            <legend>Training materials from this job</legend>
            <p className={styles.hint}>Selected materials open with this lesson. Files stay linked to the published job.</p>
            <div className={styles.formatOptions}>{availableMaterials.map(item => <label key={item.id} className={styles.formatOption}>
              <NativeCheckbox checked={attached.includes(item.id)} onChange={event => setAttached(event.target.checked
                ? [...attached, item.id] : attached.filter(id => id !== item.id))}/>
              <span>{item.title}<small>{item.kind === "library" ? "Library" : item.kind === "file" ? "File" : "Link"}</small></span>
            </label>)}</div>
          </fieldset>}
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
        <p id="lesson-publish-hint" role="status">{publishHint || (editing ? "Changes apply to this lesson only." : "Ready to assign to the selected audience.")}</p>
        {!editing && <label className={styles.formatOption}><NativeCheckbox checked={draft} onChange={event => setDraft(event.target.checked)}/>Save as draft</label>}
        <SubmitButton color="primary" pending={pending} pendingLabel={editing || draft ? "Saving…" : "Publishing…"} isDisabled={!!publishHint} aria-describedby="lesson-publish-hint">
          <Send size={16} aria-hidden="true"/>{editing ? "Save lesson content" : draft ? "Save draft" : "Publish and assign"}
        </SubmitButton>
      </footer>
    </fieldset>
  </Form>;
}

type PracticeFormProps = {
  base: string; lessonId: string; taskId: string; taskLabel: string; attempt: number; practiceRevision: string;
};

type FileFormat = Exclude<SubmissionType, "text">;
type Attachment = { id: string; type: FileFormat; file: File };
function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return Math.ceil(bytes / 1024) + " KB";
  return (bytes / 1024 ** 2).toFixed(1) + " MB";
}
const fileIcons = { image: FileImage, audio: FileAudio, video: FileVideo, document: FileText };

export function AdvisorPracticeForm({ allowedTypes, lastResponse = "", base, lessonId, taskId, taskLabel, attempt, practiceRevision }: PracticeFormProps & {
  allowedTypes: SubmissionType[]; lastResponse?: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const [response, setResponse] = useState(lastResponse);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const upload = useContentUpload("jobs", base);
  const fileTypes = allowedTypes.filter(type => type !== "text");
  const canWrite = allowedTypes.includes("text");
  const busy = pending || upload.busy;
  const empty = !attachments.length && !(canWrite && response.trim());
  const total = attachments.reduce((bytes, item) => bytes + item.file.size, 0);
  const tooLarge = attachments.some(item => item.file.size > MAX_CONTENT_BYTES);
  function addFiles(type: FileFormat, files: File[]) {
    if (!files.length) return;
    const format = submissionFormats[type];
    const extensions = format.accept.split(",");
    const invalid = files.find(file => !file.size || !extensions.some(ext => file.name.toLowerCase().endsWith(ext)));
    if (invalid) {
      upload.reset(`Choose nonempty ${format.label.toLowerCase()} files (${format.hint}). This selection wasn’t added.`);
      return;
    }
    const added = files.map(file => ({ id: crypto.randomUUID(), type, file }));
    setAttachments(previous => [...previous, ...added]);
    upload.reset();
  }
  function removeFile(id: string) {
    setAttachments(previous => previous.filter(item => item.id !== id));
    upload.reset();
  }
  if (upload.status === "SUCCEEDED") return <Feedback tone="success">Task submitted for review.</Feedback>;
  if (state.message) return <Result state={state}/>;
  return <Form className={styles.form} aria-label={taskLabel} action={action} onSubmit={event => {
    if (empty || busy || tooLarge) { event.preventDefault(); return; }
    if (!attachments.length) return;
    event.preventDefault();
    void upload.sendPractice(attachments.map(item => item.file), canWrite ? response : "", {
      "x-practice-lesson": lessonId, "x-practice-task": taskId, "x-practice-attempt": String(attempt),
      "x-practice-revision": practiceRevision,
    }, () => router.refresh());
  }}>
    <HiddenField name="operation" value="submit"/><HiddenField name="id" value={lessonId}/><HiddenField name="attempt" value={String(attempt)}/>
    <HiddenField name="taskId" value={taskId}/><HiddenField name="practiceRevision" value={practiceRevision}/>
    {allowedTypes.length > 1 && <p className={styles.hint}>{canWrite
      ? "Write a response, attach files, or do both." : "Attach one or more of the allowed formats."} Everything is reviewed together.</p>}
    {canWrite && <TextAreaField name="response" label={`Your response to ${taskLabel.toLowerCase()}${fileTypes.length ? " (optional)" : ""}`}
      value={response} onValueChange={text => { setResponse(text); upload.reset(); }} maxLength={practiceLimit}
      isRequired={!fileTypes.length} isDisabled={busy}/>}
    {fileTypes.length > 0 && <>
      <div className={styles.attachmentGrid}>{fileTypes.map(type => {
        const format = submissionFormats[type];
        const Icon = fileIcons[type];
        const count = attachments.filter(item => item.type === type).length;
        return <div key={type} className={styles.attachment} data-selected={count > 0}>
          <label>
            <NativeFileInput multiple aria-label={`Upload ${format.label.toLowerCase()} for ${taskLabel.toLowerCase()}`}
              accept={format.accept} disabled={busy} onChange={event => {
                addFiles(type, Array.from(event.target.files ?? []));
                event.target.value = "";
              }}/>
            <Icon size={21} aria-hidden="true"/>
            <span><strong>{format.label}{count > 0 && ` (${count})`}</strong><small>{format.hint}</small></span>
            <Plus size={17} aria-hidden="true"/>
          </label>
        </div>;
      })}</div>
      {attachments.length > 0 && <ol className={styles.attachmentList} aria-label={`Attachments for ${taskLabel.toLowerCase()}`}>
        {attachments.map(({ id, type, file }, index) => {
          const Icon = fileIcons[type];
          return <li key={id} data-oversize={file.size > MAX_CONTENT_BYTES}>
            <Icon size={18} aria-hidden="true"/>
            <span title={file.name}>{file.name}</span>
            <small>{file.size > MAX_CONTENT_BYTES ? "Too large" : fileSize(file.size)}</small>
            <Button type="button" isIconOnly variant="light" aria-label={`Remove ${file.name}`} aria-description={`File ${index + 1} of ${attachments.length}`}
              isDisabled={busy} onPress={() => removeFile(id)}><Trash2 size={16} aria-hidden="true"/></Button>
          </li>;
        })}
      </ol>}
      <p className={styles.hint} aria-live="polite">{attachments.length
        ? `${attachments.length} ${attachments.length === 1 ? "file" : "files"} attached · ${fileSize(total)} total · Up to ${MAX_CONTENT_MB} MB per file`
        : `Select multiple files at once or add them in batches · Up to ${MAX_CONTENT_MB} MB per file`}</p>
    </>}
    {tooLarge && <Feedback tone="danger">Each file can be up to {MAX_CONTENT_MB} MB. Remove or replace the files marked “Too large”.</Feedback>}
    {upload.feedback}
    {!attachments.length && <Result state={state}/>}
    {!upload.busy && <SubmitButton color="primary" pending={pending} isDisabled={empty || tooLarge}>
      {upload.status === "FAILED" ? "Retry submission" : attempt > 1 ? "Submit revision" : "Submit for review"}
    </SubmitButton>}
  </Form>;
}

export function AdvisorReviewForm({ id, jobKey }: { id: string; jobKey?: string }) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const [feedback, setFeedback] = useState("");
  return <Form action={action} className={styles.form}>
    {jobKey && <HiddenField name="jobKey" value={jobKey}/>}
    <HiddenField name="operation" value="review"/><HiddenField name="id" value={id}/>
    <TextAreaField name="feedback" label="Feedback for the participant" value={feedback} onValueChange={setFeedback} maxLength={2000} isRequired/>
    <div className={styles.actions}>
      <SubmitButton name="decision" value="COMPLETE" color="primary" pending={pending}>Mark complete</SubmitButton>
      <SubmitButton name="decision" value="REVISION" pending={pending}>Request revision</SubmitButton>
    </div><Result state={state}/>
  </Form>;
}


export function LessonActions({ id, revision, publication, jobKey, canMoveUp, canMoveDown }: {
  id: string; revision: number; publication: string; jobKey?: string; canMoveUp: boolean; canMoveDown: boolean;
}) {
  const [state, action, pending] = useActionState(saveAdvisorTraining, {});
  const options = [
    ...(publication === "ARCHIVED" ? [] : [["up", "↑ Move up"], ["down", "↓ Move down"]]),
    ...(publication === "PUBLISHED" ? [["DRAFT", "Unpublish"]] : [["PUBLISHED", "Publish"]]),
    ...(publication === "ARCHIVED" ? [["DRAFT", "Restore to drafts"]] : [["ARCHIVED", "Archive"]]),
  ];
  return <Form action={action} className={styles.stack}>
    <HiddenField name="id" value={id}/><HiddenField name="revision" value={revision}/>
    {jobKey && <HiddenField name="jobKey" value={jobKey}/>}
    <HiddenField name="operation" value="organize"/>
    <div className={styles.actions}>{options.map(([value, label]) =>
      <Button key={value} type="submit" name="lessonAction" value={value} size="sm"
        isDisabled={pending || (value === "up" && !canMoveUp) || (value === "down" && !canMoveDown)}
        variant="flat" color={value === "PUBLISHED" ? "primary" : value === "ARCHIVED" ? "danger" : "default"}>{label}</Button>)}</div>
    <Result state={state}/>
  </Form>;
}
