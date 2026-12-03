"use client";
import { useState } from "react";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox } from "@client/components/ui/primitives";
import styles from "./job-templates.module.css";

export type DraftBasics = {
  title: string; engagement: string; context: string | null; description: string | null; divisionIds: string[];
};
const engagements = {
  NOT_CONFIRMED: "Pending confirmation", PERFORMANCE_BASED: "Performance-based", PART_TIME_INCENTIVE: "Part-time / incentive-based",
  PART_TIME: "Part-time", FULL_TIME: "Full-time", CONTRACT: "Contract", INTERNSHIP: "Internship", INDEPENDENT_PARTNER: "Independent partner mission",
};

export function JobDraftFields({ divisions, selectedDivision, initial }: {
  divisions: {id: string; name: string}[]; selectedDivision?: string; initial?: DraftBasics;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [code, setCode] = useState("");
  const [areas, setAreas] = useState(initial?.divisionIds ?? divisions.filter(d => d.id === selectedDivision || divisions.length === 1).map(d => d.id));
  const [engagement, setEngagement] = useState(initial?.engagement ?? "NOT_CONFIRMED");
  const [visibility, setVisibility] = useState("INTERNAL");
  const [context, setContext] = useState(initial?.context ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  return <div className={styles.formFields}>
    <section><h2>Job basics</h2><div className={styles.fieldGrid}>
      <TextField label="Job title" name="title" value={title} onValueChange={setTitle} isRequired maxLength={200} placeholder="e.g. Academic Advisor"/>
      {!initial && <TextField label="Job code" name="code" value={code} onValueChange={value => setCode(value.toUpperCase())} isRequired minLength={2} maxLength={40} pattern={'[A-Z0-9][A-Z0-9_\\-]{1,39}'} placeholder="e.g. ADVISOR-01" description="Use a unique code with letters, numbers, hyphens or underscores."/>}
    </div>
    <fieldset className={styles.areas}><legend>Business areas</legend><small>Select at least one.</small>
      <div>{divisions.map((d, index) => <Checkbox key={d.id} name="divisionIds" value={d.id} isSelected={areas.includes(d.id)} isRequired={index === 0 && areas.length === 0} onValueChange={checked => setAreas(checked ? [...areas, d.id] : areas.filter(id => id !== d.id))}>{d.name}</Checkbox>)}</div>
    </fieldset></section>
    <section><h2>Posting details</h2><div className={styles.fieldGrid}>
      {!initial && <ChoiceField label="Audience" name="visibility" value={visibility} onValueChange={setVisibility} options={[{value:"INTERNAL", label:"Internal"}, {value:"PUBLIC", label:"Public when published"}]}/>}
      <ChoiceField label="Engagement" name="engagement" value={engagement} onValueChange={setEngagement} options={Object.entries(engagements).map(([value,label]) => ({value,label}))}/>
      <TextField className={styles.full} label="Department or context (optional)" name="context" value={context} onValueChange={setContext} maxLength={500}/>
      <TextAreaField className={styles.full} label="Job description (optional)" name="description" value={description} onValueChange={setDescription} minRows={3} maxLength={4000} placeholder="Describe the role and its main responsibilities."/>
    </div></section>
  </div>;
}
