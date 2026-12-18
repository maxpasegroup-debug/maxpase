"use client";

import { useActionState } from "react";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { levelLeadStages } from "@client/lib/level-leads";
import { saveLevelLead } from "@server/view-actions/ssr-function";
import s from "./job-levels.module.css";

type Lead = { id: string; revision: number; name: string; phone: string; stage: string; followUp: string; notes: string };

export function LevelLeadForm({ jobKey, lead }: { jobKey: string; lead?: Lead }) {
  const [result, action, pending] = useActionState(saveLevelLead, {});
  return <Form action={action} className={"nj-form " + s.leadForm}>
    <HiddenField name="jobKey" value={jobKey}/>
    {lead && <><HiddenField name="id" value={lead.id}/><HiddenField name="revision" value={lead.revision}/></>}
    <div className={s.leadFields}>
      <TextField name="name" label="Lead name" defaultValue={lead?.name} maxLength={120} isRequired/>
      <TextField name="phone" type="tel" label="Phone number" placeholder="+91 98765 43210" defaultValue={lead?.phone} maxLength={40} isRequired/>
      <ChoiceField name="stage" label="Status" defaultValue={lead?.stage ?? "New"} options={levelLeadStages.map(value => ({ value, label: value }))} required/>
      <TextField name="followUp" type="date" label="Next follow-up" defaultValue={lead?.followUp}/>
    </div>
    <TextAreaField name="notes" label="Notes" defaultValue={lead?.notes} maxLength={1000}/>
    {!lead && <Checkbox name="consent" value="on" isRequired>This person agreed to be contacted.</Checkbox>}
    <Button type="submit" color="primary" isDisabled={pending}>{pending ? "Saving…" : lead ? "Save changes" : "Save lead"}</Button>
    {result.error && <Feedback tone="danger">{result.error}</Feedback>}
    {result.message && <Feedback tone="success">{result.message}</Feedback>}
  </Form>;
}
