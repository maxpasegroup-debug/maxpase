"use client";

import { startTransition, useActionState, useState } from "react";
import { Save, Send } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { NativeSelect, TextField, TextAreaField } from "@client/components/ui/form-fields";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { niceJobsAction } from "@server/view-actions/ssr-function";
import styles from "./job-templates.module.css";

type Values = {
  title: string; description: string; engagement: string; location: string; workArrangement: string;
  eligibility: string; compensation: string; incentives: string;
};
const empty: Values = { title: "", description: "", engagement: "NOT_CONFIRMED", location: "", workArrangement: "PENDING",
  eligibility: "", compensation: "", incentives: "" };
const types = [
  ["NOT_CONFIRMED", "Select a job type"], ["FULL_TIME", "Full-time"], ["PART_TIME", "Part-time"], ["CONTRACT", "Contract"],
  ["INTERNSHIP", "Internship"], ["PERFORMANCE_BASED", "Performance-based"], ["PART_TIME_INCENTIVE", "Part-time with incentives"],
].map(([value, label]) => ({ value, label }));

function PostingSelect({ label, name, value, onValueChange, options, required }: {
  label: string; name: string; value: string; onValueChange: (value: string) => void;
  options: { value: string; label: string }[]; required?: boolean;
}) {
  return <label className={styles.postingSelect}>{label}
    <NativeSelect name={name} required={required} value={value} onChange={event => onValueChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </NativeSelect>
  </label>;
}

export function AdminJobPosting({ postingKey, divisions, selectedDivision, publishIds, initial, id, revision = 0 }: {
  postingKey: string; divisions: { id: string; name: string }[]; selectedDivision?: string; publishIds: string[];
  initial?: Partial<Values>; id?: string; revision?: number;
}) {
  const [state, action, pending] = useActionState(niceJobsAction, {});
  const [values, setValues] = useState({ ...empty, ...initial });
  const [division, setDivision] = useState(divisions.find(d => d.id === selectedDivision)?.id ?? (divisions.length === 1 ? divisions[0].id : ""));
  const field = (name: keyof Values) => ({ name, value: values[name], onValueChange: (value: string) => setValues(previous => ({ ...previous, [name]: value })) });
  return <div className={styles.editor}><Form className="nj-form" action={action} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const form = new FormData(event.currentTarget, submitter);
    startTransition(() => action(form));
  }}>
    <HiddenField name="realm" value="jobs"/><HiddenField name="operation" value="admin-posting"/>
    <HiddenField name="postingKey" value={postingKey}/><HiddenField name="revision" value={revision}/>
    {id && <HiddenField name="id" value={id}/>}
    <div className={styles.formFields}>
      <section><div className={styles.fieldGrid}>
        <TextField className={styles.full} label="Job title" isRequired maxLength={200} {...field("title")}/>
        {divisions.length === 1 ? <HiddenField name="divisionId" value={division}/> :
          <PostingSelect label="Business area" name="divisionId" required value={division} onValueChange={setDivision}
            options={[{ value: "", label: "Select a business area" }, ...divisions.map(d => ({ value: d.id, label: d.name }))]}/>}
        <PostingSelect label="Job type" options={types} {...field("engagement")}/>
        <PostingSelect label="Work arrangement" options={[{ value: "PENDING", label: "Select an arrangement" }, { value: "ONSITE", label: "On-site" },
          { value: "REMOTE", label: "Remote" }, { value: "HYBRID", label: "Hybrid" }]} {...field("workArrangement")}/>
        <TextField label="Location" placeholder="City or remote hiring region" maxLength={4000} {...field("location")}/>
        <TextField label="Pay" placeholder="Amount or range and pay period" maxLength={4000} {...field("compensation")}/>
        <TextField label="Incentives (optional)" maxLength={4000} {...field("incentives")}/>
        <TextAreaField className={styles.full} label="Job description" minRows={3} maxLength={4000} {...field("description")}/>
        <TextAreaField className={styles.full} label="Qualifications" placeholder="Who can apply?" minRows={2} maxLength={4000} {...field("eligibility")}/>
      </div></section>
      {state.error && <Feedback tone="danger">{state.error}</Feedback>}
      <div>
        <small>{divisions.length === 1 && <>{divisions[0].name}. </>}Drafts are private. Published jobs appear on the public job board with you as the reporting manager.</small>
        <div className={styles.postingActions}>
          <SubmitButton name="intent" value="draft" variant="bordered" className={styles.secondary} pending={pending} startContent={<Save size={16}/>}>Save draft</SubmitButton>
          {publishIds.length > 0 && <SubmitButton name="intent" value="publish" color="primary" className="button" pending={pending}
            isDisabled={!publishIds.includes(division)} startContent={<Send size={16}/>}>Publish job</SubmitButton>}
        </div>
      </div>
    </div>
  </Form></div>;
}
