"use client";
import { useActionState, useState } from "react";
import styles from "./admin-programme.module.css";
import { initialJourneyJobs, moveJourneyJob } from "@client/lib/journey-job-placement";
import { useRouter } from "next/navigation";
import type { FutureChapters } from "@server/services/nicejobs/future-chapters";
import { publishFutureChapters, type IntroVideoActionState } from "@server/view-actions/ssr-function";
import { NativeSelect } from "@client/components/ui/form-fields";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";

type JourneyPublicationProps = {
  chapters: FutureChapters;
  welcome?: FutureChapters[number];
  expected: string | null;
  realm: string;
  levelJobs?: (string | null)[];
  jobChoices?: { key: string; title: string; template: { code: string } }[];
  opportunityChapters?: { title: string; href?: string }[];
};

export function JourneyPublicationForm(props: JourneyPublicationProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous:IntroVideoActionState, data:FormData) => {
    const result = await publishFutureChapters(previous,data);
    if (result.message) router.refresh();
    return result;
  },{});
  return <section className={styles.editor} aria-label="Journey level settings"><p>Choose one job per level. Selecting a job from another level swaps their positions. Clearing a level returns its published job to Missions.</p>
    {props.jobChoices?.length === 0 && <p>No published jobs are available in your business areas.</p>}
    <Form key={props.expected} action={action} className={`nj-form ${styles.form}`}>
      <JourneyFields {...props}/>
      <SubmitButton color="primary" pending={pending} pendingLabel="Publishing…">Publish journey levels</SubmitButton>
      {state.message && <Feedback tone="success">{state.message}</Feedback>}{state.error && <Feedback tone="danger">{state.error}</Feedback>}
    </Form></section>;
}

function JourneyFields({ chapters, welcome, expected, realm, opportunityChapters, levelJobs, jobChoices }: JourneyPublicationProps) {
  const [selected, setSelected] = useState(() => (levelJobs ?? initialJourneyJobs).map(key =>
    jobChoices?.find(job => job.template.code === key)?.key ?? key));
  function jobField(level: number) {
    if (!jobChoices) return null;
    const code = selected[level - 1];
    return <label>Level {level} job<NativeSelect name={"job" + level} value={code ?? ""} onChange={event => {
      const job = event.currentTarget.value || null;
      setSelected(current => moveJourneyJob(current, level - 1, job));
    }}>
      <option value="">{level === 1 ? "Welcome and setup" : level > 3 ? "Use chapter preview" : "No job selected"}</option>
      {code && !jobChoices.some(job => job.key === code) && <option value={code}>{code} · Current assignment</option>}
      {jobChoices.map(job => <option key={job.key} value={job.key}>{job.title} · {job.template.code}</option>)}
    </NativeSelect></label>;
  }
  return <><HiddenField name="expected" value={expected ?? ""}/><HiddenField name="realm" value={realm}/>
      {welcome && <fieldset><legend>Level 1</legend>{jobField(1)}<TextField label="Welcome title" name="title1" defaultValue={welcome.title} minLength={3} maxLength={80} isRequired/><TextAreaField label="Welcome description" name="description1" defaultValue={welcome.description} minLength={8} maxLength={240} isRequired/></fieldset>}
      {(opportunityChapters ?? [{ title: "" }, { title: "" }]).map((chapter, index) => <fieldset key={index + 2}><legend>Level {index + 2}</legend>
        {jobField(index+2)}{!jobChoices && <strong>{chapter.title}</strong>}{chapter.href && <Link href={chapter.href}>View opportunity settings</Link>}
      </fieldset>)}
      {chapters.map((entry,index) => <fieldset key={index}><legend>Level {index+4}</legend>{jobField(index+4)}
        <TextField label="Title" name={"title"+(index+4)} defaultValue={entry.title} minLength={3} maxLength={80} isRequired/>
        <TextAreaField label="Preview" name={"description"+(index+4)} defaultValue={entry.description} minLength={8} maxLength={240} isRequired/></fieldset>)}
    </>;
}
