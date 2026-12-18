"use client";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import { initialJourneyJobs, moveJourneyJob } from "@client/lib/journey-job-placement";
import type { FutureChapters } from "@server/services/nicejobs/future-chapters";
import { publishFutureChapters, type IntroVideoActionState } from "@server/view-actions/ssr-function";
import styles from "./admin-programme.module.css";

type JourneyPublicationProps = {
  lessonDays?: Record<string, number>;
  catalog?: boolean; chapters: FutureChapters;
  welcome?: FutureChapters[number];
  expected: string | null;
  realm: string;
  assignLevel?: number;
  workspace?: string;
  levelJobs?: (string | null)[];
  jobChoices?: { key: string; title: string; template: { code: string } }[];
  opportunityChapters?: { title: string; href?: string }[];
};

export function JourneyPublicationForm(props: JourneyPublicationProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous: IntroVideoActionState, data: FormData) => {
    const job = props.assignLevel && data.get("job" + props.assignLevel);
    if (props.assignLevel && (typeof job !== "string" || !job)) return { error: "Choose a job for level " + props.assignLevel + "." };
    const result = await publishFutureChapters(previous, data);
    if (result.message) {
      if (props.assignLevel && props.workspace && typeof job === "string") {
        router.push(props.workspace + "&" + new URLSearchParams({ lessonJob: job, lessonLevel: String(props.assignLevel) }));
      } else router.refresh();
    }
    return result;
  }, {});
  return <section className={styles.editor} aria-label="Journey level settings">
    <p>Choose the job for each level. Moving a job swaps its position with the job at the destination. Its lessons move with it.</p>
    {props.jobChoices?.length === 0 && <p>No published jobs are available in your business areas.</p>}
    <Form key={props.expected} action={action} className={`nj-form ${styles.form}`}>
      <JourneyFields {...props}/>
      <SubmitButton color="primary" pending={pending} pendingLabel="Publishing…">{props.assignLevel ? "Save and add lesson" : "Publish journey levels"}</SubmitButton>
      {state.message && <Feedback tone="success">{state.message}</Feedback>}{state.error && <Feedback tone="danger">{state.error}</Feedback>}
    </Form>
  </section>;
}

function JourneyFields({ lessonDays, catalog, chapters, welcome, expected, realm, opportunityChapters, levelJobs, jobChoices }: JourneyPublicationProps) {
  const [selected, setSelected] = useState(() => (levelJobs ?? initialJourneyJobs).map(key =>
    jobChoices?.find(job => job.template.code === key)?.key ?? key));
  const [days, setDays] = useState<Record<string, string>>({});
  const choices = jobChoices?.map(job => ({ value: job.key, label: job.title + " · " + job.template.code }));
  if (catalog) return <>
    <HiddenField name="expected" value={expected ?? ""}/><HiddenField name="realm" value={realm}/>
    <HiddenField name="catalogOrder" value="1"/>
    <p>Participants have this many days from starting their first lesson. On-time submissions can be approved later. Leave blank for no deadline. Changes apply to new starts and restarts.</p>
    {selected.map((key, index) => <fieldset key={index} className={styles.levelField}>
      <legend>Level {index + 1}</legend>
      <ChoiceField aria-label={"Job for level " + (index + 1)} value={key ?? ""} options={choices ?? []}
        onValueChange={value => setSelected(current => moveJourneyJob(current, index, value))}/>
      <HiddenField name="orderedJob" value={key ?? ""}/>
      {key && <TextField label={"Lesson time limit for level " + (index + 1) + " (days)"} type="number" min={1} step={1} max={36500}
        name="lessonDays" placeholder="No time limit" value={days[key] ?? String(lessonDays?.[key] ?? "")}
        onValueChange={value => setDays(current => ({ ...current, [key]: value }))}/>}
    </fieldset>)}
  </>;
  return <>
    <HiddenField name="expected" value={expected ?? ""}/><HiddenField name="realm" value={realm}/>
    {selected.map((code, index) => {
      const level = index + 1;
      const preview = level === 1 ? welcome : chapters[level - 4];
      const opportunity = opportunityChapters?.[level - 2];
      const empty = level === 1 ? "Welcome and setup" : level > 3 ? "Use chapter preview" : "No job selected";
      const currentChoice = code && !choices?.some(job => job.value === code) ? [{ value: code, label: code + " · Current assignment" }] : [];
      return <fieldset key={level} id={"assign-level-" + level} className={styles.levelField}>
        <legend>Level {level}</legend>
        {choices && <>
          <ChoiceField aria-label={"Level " + level + " job"} value={code ?? ""}
            options={[{ value: "", label: empty }, ...currentChoice, ...choices]}
            onValueChange={value => setSelected(current => moveJourneyJob(current, index, value || null))}/>
          <HiddenField name={"job" + level} value={code ?? ""}/>
        </>}
        {opportunity && <>{!choices && <strong>{opportunity.title}</strong>}
          {opportunity.href && <Link href={opportunity.href}>View opportunity settings</Link>}</>}
        {preview && <details className={styles.preview}>
          <summary>{level === 1 ? "Welcome text" : "Coming-soon preview"}<ChevronDown size={14} aria-hidden/></summary>
          <div><TextField label="Title" name={"title" + level} defaultValue={preview.title} minLength={3} maxLength={80} isRequired/>
            <TextAreaField label="Description" name={"description" + level} defaultValue={preview.description} minLength={8} maxLength={240} isRequired/>
          </div>
        </details>}
      </fieldset>;
    })}
  </>;
}
