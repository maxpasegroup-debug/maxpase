"use client";
import { useState } from "react";
import { Checkbox } from "@client/components/ui/primitives";
import layout from "./worker-activity.module.css";

export function MonthlyTemplatePicker({ choices, selected }: {
  choices: { id: string; title: string; frequency: string }[]; selected: string[];
}) {
  const [ids, setIds] = useState(selected);
  return <fieldset className={layout.picker}><legend>Activity templates</legend><p aria-live="polite">{ids.length} of 6 selected</p>
    {choices.map(row => <Checkbox name="templateId" value={row.id} key={row.id} isSelected={ids.includes(row.id)}
      isDisabled={ids.length >= 6 && !ids.includes(row.id)}
      onValueChange={checked => setIds(old => checked ? [...old, row.id] : old.filter(id => id !== row.id))}>
      {row.title} · {row.frequency.toLowerCase()}</Checkbox>)}</fieldset>;
}
