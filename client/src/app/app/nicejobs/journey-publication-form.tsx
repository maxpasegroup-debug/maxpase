"use client";
import { useActionState } from "react";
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
  jobChoices?: { title: string; template: { code: string } }[];
  opportunityChapters?: { title: string; href?: string }[];
};

export function JourneyPublicationForm({ chapters, welcome, expected, realm, opportunityChapters, levelJobs, jobChoices }: JourneyPublicationProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous:IntroVideoActionState, data:FormData) => {
    const result = await publishFutureChapters(previous,data);
    if (result.message) router.refresh();
    return result;
  },{});
  const selected = levelJobs ?? [null, "JOB-001", "JOB-DCM", null, null];
  function jobField(level: number) {
    if (!jobChoices) return null;
    const code = selected[level - 1];
    return <label>Level {level} job<NativeSelect name={"job" + level} defaultValue={code ?? ""}>
      <option value="">{level === 1 ? "Welcome and setup" : level > 3 ? "Use chapter preview" : "No job selected"}</option>
      {code && !jobChoices.some(job => job.template.code === code) && <option value={code}>{code} · Currently unavailable</option>}
      {jobChoices.map(job => <option key={job.template.code} value={job.template.code}>{job.title} · {job.template.code}</option>)}
    </NativeSelect></label>;
  }
  return <section className="nj-workspace"><h2>Participant journey levels</h2><p>Select a published job for each level. Levels without a job use their welcome or preview text.</p>
    {jobChoices?.length === 0 && <p>No published jobs are available in your business areas.</p>}
    <Form key={expected} action={action} className="nj-form"><HiddenField name="expected" value={expected ?? ""}/><HiddenField name="realm" value={realm}/>
      {welcome && <fieldset><legend>Level 1</legend>{jobField(1)}<TextField label="Welcome title" name="title1" defaultValue={welcome.title} minLength={3} maxLength={80} isRequired/><TextAreaField label="Welcome description" name="description1" defaultValue={welcome.description} minLength={8} maxLength={240} isRequired/></fieldset>}
      {(opportunityChapters ?? [{ title: "" }, { title: "" }]).map((chapter, index) => <fieldset key={index + 2}><legend>Level {index + 2}</legend>
        {jobField(index+2)}{!jobChoices && <strong>{chapter.title}</strong>}{chapter.href && <Link href={chapter.href}>View opportunity settings</Link>}
      </fieldset>)}
      {chapters.map((entry,index) => <fieldset key={index}><legend>Level {index+4}</legend>{jobField(index+4)}
        <TextField label="Title" name={"title"+(index+4)} defaultValue={entry.title} minLength={3} maxLength={80} isRequired/>
        <TextAreaField label="Preview" name={"description"+(index+4)} defaultValue={entry.description} minLength={8} maxLength={240} isRequired/></fieldset>)}
      <SubmitButton color="primary" pending={pending} pendingLabel="Publishing…">Publish journey levels</SubmitButton>
      {state.message && <Feedback tone="success">{state.message}</Feedback>}{state.error && <Feedback tone="danger">{state.error}</Feedback>}
    </Form></section>;
}
