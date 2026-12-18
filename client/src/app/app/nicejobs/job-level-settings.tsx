"use client";

import { ArrowDown, ArrowUp, ArrowUpRight, Clock3, Layers3, LockKeyhole, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { publishFutureChapters, type IntroVideoActionState } from "@server/view-actions/ssr-function";
import styles from "./job-level-settings.module.css";

type Job = { key: string; title: string; code: string; days: string; href: string };
type Settings = { jobs: Job[]; expected: string | null; editable: boolean; focusJob?: string };

export function JobLevelSettings(props: Settings) {
  const router = useRouter();
  const [state, save, pending] = useActionState(async (previous: IntroVideoActionState, form: FormData) => {
    const result = await publishFutureChapters(previous, form);
    if (result.message) router.refresh();
    return result;
  }, {});
  if (!props.jobs.length) return <div className={styles.empty}>
    <Layers3 size={28} aria-hidden/><h2>No job levels yet</h2>
    <p>Published public jobs appear here automatically.</p>
  </div>;
  return <Form aria-label="Job levels" action={save} className={styles.form}>
    <LevelRows key={props.expected} {...props} pending={pending} state={state}/>
  </Form>;
}

function LevelRows({jobs, expected, editable, focusJob, pending, state}: Settings & {
  pending: boolean; state: IntroVideoActionState;
}) {
  // The deadline travels with its role, including when two roles share one posting.
  const [rows, setRows] = useState(jobs);
  const [announcement, announce] = useState("");
  const dirty = rows.some((row, index) => row.key !== jobs[index]?.key || row.days !== jobs[index]?.days);
  const limited = rows.filter(job => job.days).length;
  function move(index: number, offset: number) {
    const to = index + offset;
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    [next[index], next[to]] = [next[to], next[index]];
    setRows(next);
    announce(next[to].title + " moved to level " + (to + 1) + ".");
  }
  return <>
    <HiddenField name="expected" value={expected ?? ""}/>
    <HiddenField name="realm" value="jobs"/>
    <HiddenField name="catalogOrder" value="1"/>
    <div className={styles.heading}>
      <h2>Job levels <span>{rows.length}</span></h2>
      <span>{limited} with a deadline · {rows.length - limited} unlimited</span>
    </div>
    <div className={styles.note}><Clock3 size={18} aria-hidden/>
      <p>The timer starts when a participant opens the first lesson. {editable && "Leave days blank for no deadline. "}
        Changes apply to new starts and restarts. On-time submissions can be approved later.</p>
    </div>
    {!editable && <p className={styles.restricted}><LockKeyhole size={15} aria-hidden/>Publishing access is required to change levels and deadlines.</p>}
    {focusJob && !rows.some(job => job.key === focusJob) && <Feedback tone="warning">The selected job is no longer available in these levels.</Feedback>}
    <span className={styles.srOnly} role="status">{announcement}</span>
    <ol className={styles.list} aria-label="Participant level order">
      {rows.map((job, index) => <li key={job.key} className={styles.row} id={job.key === focusJob ? "selected-job" : undefined}>
        <span className={styles.number}>Level {index + 1}</span>
        <div className={styles.identity}>
          <Anchor href={job.href} aria-label={"Manage " + job.title}>{job.title}<ArrowUpRight size={15} aria-hidden/></Anchor>
          <small>{job.code}</small>
        </div>
        {editable ? <>
          <HiddenField name="orderedJob" value={job.key}/>
          <TextField className={styles.days} label="Lesson deadline (days)" aria-label={"Lesson deadline in days for " + job.title}
            name="lessonDays" type="number" inputMode="numeric" min={1} max={36500} step={1} isReadOnly={pending}
            placeholder="No deadline" value={job.days}
            onValueChange={days => setRows(current => current.map(row => row.key === job.key ? {...row, days} : row))}/>
          <div className={styles.move}>
            <Button isIconOnly type="button" variant="bordered" aria-label={"Move " + job.title + " up"}
              isDisabled={pending || index === 0} onPress={() => move(index, -1)}><ArrowUp size={17} aria-hidden/></Button>
            <Button isIconOnly type="button" variant="bordered" aria-label={"Move " + job.title + " down"}
              isDisabled={pending || index === rows.length - 1} onPress={() => move(index, 1)}><ArrowDown size={17} aria-hidden/></Button>
          </div>
        </> : <span className={styles.limit}>{job.days ? job.days + (job.days === "1" ? " day" : " days") : "No deadline"}</span>}
      </li>)}
    </ol>
    {editable && <footer className={styles.actions}>
      {state.error ? <Feedback tone="danger">{state.error}</Feedback> : !dirty && state.message ? <Feedback tone="success">{state.message}</Feedback>
        : <span>{dirty ? "Unsaved changes" : "Use the arrows to reorder jobs."}</span>}
      <Button type="button" variant="light" isDisabled={!dirty || pending} onPress={() => { setRows(jobs); announce("Changes discarded."); }}>
        <RotateCcw size={15} aria-hidden/>Reset
      </Button>
      <SubmitButton color="primary" pending={pending} pendingLabel="Saving…" isDisabled={!dirty}>Save changes</SubmitButton>
    </footer>}
  </>;
}
