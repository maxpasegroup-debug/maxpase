"use client";

import { startTransition, useActionState, useState } from "react";
import { initialJourneyJobs, journeyJobKey } from "@client/lib/journey-job-placement";
import { journeyLevelCount, levelRequirementLabel } from "@client/lib/job-level-requirement";
import { Plus, Save, Send } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import type { PostingRole } from "@server/services/nicejobs/admin-posting";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { NativeSelect, TextField, TextAreaField } from "@client/components/ui/form-fields";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { niceJobsAction } from "@server/view-actions/ssr-function";
import { PostingResourceEditor } from "./posting-resource-editor";
import styles from "./job-templates.module.css";

type Values = {
  title: string; description: string; engagement: string; location: string; workArrangement: string;
  eligibility: string; compensation: string; companyName: string;
};
const empty: Values = { title: "", description: "", engagement: "NOT_CONFIRMED", location: "", workArrangement: "PENDING",
  eligibility: "", compensation: "", companyName: "" };
const types = [
  ["NOT_CONFIRMED", "Select a job type"], ["FULL_TIME", "Full-time"], ["PART_TIME", "Part-time"], ["CONTRACT", "Contract"],
  ["INTERNSHIP", "Internship"], ["PERFORMANCE_BASED", "Performance-based"], ["PART_TIME_INCENTIVE", "Part-time with incentives"],
].map(([value, label]) => ({ value, label }));

const levelOptions = Array.from({ length: journeyLevelCount + 1 }, (_, minimum) => ({
  value: String(minimum), label: levelRequirementLabel(minimum),
}));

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

export function AdminJobPosting({ base, postingKey, divisions, selectedDivision, publishIds, initial, id, code, levelJobs = initialJourneyJobs, revision = 0 }: {
  base: string; postingKey: string; divisions: { id: string; name: string }[]; selectedDivision?: string; publishIds: string[];
  code?: string; levelJobs?: (string | null)[];
  initial?: Partial<Values> & { roles?: PostingRole[]; incentives?: string }; id?: string; revision?: number;
}) {
  const [state, action, pending] = useActionState(niceJobsAction, {});
  const [values, setValues] = useState({ ...empty, ...initial });
  const liveLevel = (roleId: string) => levelJobs.findIndex(key => code && (key === journeyJobKey(code, roleId) ||
    (key === code && roleId === initial?.roles?.[0]?.id))) + 1;
  const [roles, setRoles] = useState(() => (initial?.roles ?? [{
    id: postingKey, title: initial?.title ?? "", incentive: initial?.incentives ?? "", slots: null
  }]).map(role => ({ ...role, placement: String(role.journeyLevel ?? liveLevel(role.id)), minimumCompletedLevels: String(role.minimumCompletedLevels ?? 0), resources: role.resources ?? [], slots: String(role.slots ?? "") })));
  const incompleteUpload = roles.some(role => role.resources.some(item => item.kind === "file" && !item.fileId));
  const updateRole = (id: string, field: "placement" | "title" | "incentive" | "slots" | "minimumCompletedLevels", value: string) =>
    setRoles(current => current.map(role => role.id === id ? { ...role, [field]: value } : role));
  const [division, setDivision] = useState(divisions.find(d => d.id === selectedDivision)?.id ?? (divisions.length === 1 ? divisions[0].id : ""));
  const field = (name: keyof Values) => ({ name, value: values[name], onValueChange: (value: string) => setValues(previous => ({ ...previous, [name]: value })) });
  return <div className={styles.editor}><Form className="nj-form" action={action} onSubmit={event => {
    event.preventDefault();
    if (pending || incompleteUpload) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const form = new FormData(event.currentTarget, submitter);
    startTransition(() => action(form));
  }}>
    <HiddenField name="realm" value="jobs"/><HiddenField name="operation" value="admin-posting"/>
    <HiddenField name="postingKey" value={postingKey}/><HiddenField name="revision" value={revision}/>
    {levelJobs.map((key, i) => <HiddenField key={i} name="expectedJourney" value={key ?? ""}/>)}
    {id && <HiddenField name="id" value={id}/>}
    <div className={styles.formFields}>
      <section><h2>Company details</h2><div className={styles.fieldGrid}>
        {divisions.length === 1 ? <HiddenField name="divisionId" value={division}/> :
          <PostingSelect label="Business area" name="divisionId" required value={division} onValueChange={setDivision}
            options={[{ value: "", label: "Select a business area" }, ...divisions.map(d => ({ value: d.id, label: d.name }))]}/>}
        <TextField label="Company" isRequired maxLength={200} {...field("companyName")}/>
        <TextField label="Company title" isRequired maxLength={200} {...field("title")}/>
        <TextAreaField className={styles.full} label="Company description" isRequired minRows={3} maxLength={4000} {...field("description")}/>
      </div></section>
      <section><h2>Jobs</h2>
        {roles.map((role, index) => <fieldset className={styles.postingRole} key={role.id}>
          <legend>Job {index + 1}</legend>
          <HiddenField name="jobRoleId" value={role.id}/><HiddenField name="jobResources" value={JSON.stringify(role.resources)}/>
          <div className={styles.fieldGrid}>
            <TextField className={styles.full} name="jobTitle" label="Job title" isRequired maxLength={200} value={role.title} onValueChange={v => updateRole(role.id, "title", v)}/>
            <TextField name="jobIncentive" label="Incentive" isRequired maxLength={4000} value={role.incentive} onValueChange={v => updateRole(role.id, "incentive", v)}/>
            <TextField name="vacancySlots" label="Vacancy slots" isRequired type="number" min={1} max={2147483647} step={1} value={role.slots} onValueChange={v => updateRole(role.id, "slots", v)}/>
            <HiddenField name="journeyLevel" value={Number(role.placement) === liveLevel(role.id) ? "" : role.placement}/>
            <label className={styles.postingSelect}>Post this job to
              <NativeSelect value={role.placement} onChange={event => updateRole(role.id, "placement", event.target.value)}>
                <option value="0">Missions</option>
                {levelJobs.map((key, i) => {
                  const occupied = !!key && key.split("/")[0] !== code || roles.some(other => other.id !== role.id && Number(other.placement) === i + 1);
                  return <option key={i} value={i + 1} disabled={occupied}>Journey · Level {i + 1}{occupied ? " (occupied)" : ""}</option>;
                })}
              </NativeSelect>
            </label>
            <PostingSelect label="Who can apply?" name="minimumCompletedLevels" value={role.minimumCompletedLevels} options={levelOptions}
              onValueChange={value => updateRole(role.id, "minimumCompletedLevels", value)}/>
          </div>
          <PostingResourceEditor base={base} division={division} roleId={role.id} resources={role.resources}
            onChange={update => setRoles(current => current.map(row => row.id === role.id ? { ...row, resources: update(row.resources) } : row))}/>
          {roles.length > 1 && <Button type="button" variant="light" aria-label={`Remove job ${index + 1}`} onPress={() => setRoles(current => current.filter(item => item.id !== role.id))}>Remove job</Button>}
        </fieldset>)}
        <Button type="button" variant="bordered" isDisabled={roles.length >= 40} startContent={<Plus size={16}/>}
          onPress={() => setRoles(current => [...current, { id: crypto.randomUUID(), title: "", placement: "0", incentive: "", slots: "", minimumCompletedLevels: "0", resources: [] }])}>Add another job</Button>
      </section>
      <section><h2>Employment details</h2><div className={styles.fieldGrid}>

        <PostingSelect label="Job type" options={types} {...field("engagement")}/>
        <PostingSelect label="Work arrangement" options={[{ value: "PENDING", label: "Select an arrangement" }, { value: "ONSITE", label: "On-site" },
          { value: "REMOTE", label: "Remote" }, { value: "HYBRID", label: "Hybrid" }]} {...field("workArrangement")}/>
        <TextField label="Location" placeholder="City or remote hiring region" maxLength={4000} {...field("location")}/>
        <TextField label="Pay" placeholder="Amount or range and pay period" maxLength={4000} {...field("compensation")}/>
        <TextAreaField className={styles.full} label="Qualifications" placeholder="Who can apply?" minRows={2} maxLength={4000} {...field("eligibility")}/>
      </div></section>
      {incompleteUpload && <small>Upload the selected files or remove their entries before saving.</small>}
      {state.error && <Feedback tone="danger">{state.error}</Feedback>}
      <div>
        <small>{divisions.length === 1 && <>{divisions[0].name}. </>}Drafts are private. Published jobs appear on the public job board with you as the reporting manager.</small>
        <div className={styles.postingActions}>
          <SubmitButton name="intent" value="draft" formNoValidate variant="bordered" className={styles.secondary} pending={pending} isDisabled={incompleteUpload} startContent={<Save size={16}/>}>Save draft</SubmitButton>
          {publishIds.length > 0 && <SubmitButton name="intent" value="publish" color="primary" className="button" pending={pending}
            isDisabled={incompleteUpload || !publishIds.includes(division)} startContent={<Send size={16}/>}>Publish job</SubmitButton>}
        </div>
      </div>
    </div>
  </Form></div>;
}
