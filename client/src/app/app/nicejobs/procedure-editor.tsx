"use client";

import { ArrowDown, ArrowUp, ChevronDown, ListOrdered, Plus, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Button } from "@client/components/ui/primitives";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import ui from "./procedure-editor.module.css";

export type ProcedureStep = { key: number; fields: Record<string, string> };
type Choice = { id: string; name: string };

export function ProcedureOptions({ label, children }: { label: string; children: ReactNode }) {
  return <details className={ui.options}>
    <summary>{label}<ChevronDown size={15} aria-hidden="true"/></summary>
    <div className={ui.optionFields}>{children}</div>
  </details>;
}

export function ProcedureSteps({ steps, setSteps, resources, tasks }: {
  steps: ProcedureStep[]; setSteps: Dispatch<SetStateAction<ProcedureStep[]>>; resources: Choice[]; tasks: Choice[];
}) {
  const headingId = useId();
  const list = useRef<HTMLOListElement>(null);
  const nextKey = useRef(steps.length);
  const focusKey = useRef<number | null>(null);
  const [removed, setRemoved] = useState<{ step: ProcedureStep; index: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useLayoutEffect(() => {
    if (focusKey.current === null) return;
    list.current?.querySelector<HTMLInputElement>(`[data-step-key="${focusKey.current}"] input`)?.focus();
    focusKey.current = null;
  }, [steps]);

  function change(key: number, field: string, value: string) {
    setSteps(rows => rows.map(row => row.key === key ? { ...row, fields: { ...row.fields, [field]: value } } : row));
  }
  function add() {
    if (steps.length >= 30) return;
    const key = nextKey.current++;
    focusKey.current = key;
    setSteps([...steps, { key, fields: { title: "", instruction: "" } }]);
    setAnnouncement("Step " + (steps.length + 1) + " added.");
  }
  function move(index: number, offset: number) {
    const next = [...steps];
    const [step] = next.splice(index, 1);
    next.splice(index + offset, 0, step);
    focusKey.current = step.key;
    setSteps(next);
    setAnnouncement("Moved step " + (index + 1) + " to position " + (index + offset + 1) + ".");
  }
  function remove(index: number) {
    if (steps.length <= 1) return;
    setRemoved({ step: steps[index], index });
    const next = steps.filter((_, i) => i !== index);
    focusKey.current = next[Math.min(index, next.length - 1)].key;
    setSteps(next);
    setAnnouncement("Step " + (index + 1) + " removed.");
  }
  function undo() {
    if (!removed || steps.length >= 30) return;
    const next = [...steps];
    next.splice(removed.index, 0, removed.step);
    focusKey.current = removed.step.key;
    setSteps(next);
    setRemoved(null);
    setAnnouncement("Step restored.");
  }
  return <section className={ui.card} aria-labelledby={headingId}>
    <header className={ui.cardHeader}><ListOrdered aria-hidden="true" size={19}/><h2 id={headingId}>Procedure steps</h2></header>
    <div className={ui.builder}>
      <ol ref={list} className={ui.steps}>{steps.map(({ key, fields }, i) => {
        const step = "Step " + (i + 1);
        return <li key={key} data-step-key={key} className={ui.step}>
          <div className={ui.stepHeader}>
            <h3>Step <span className={ui.number}>{i + 1}</span></h3>
            {steps.length > 1 && <div className={ui.tools}>
              <Button type="button" isIconOnly title="Move up" aria-label={"Move " + step + " up"} isDisabled={i === 0} onPress={() => move(i, -1)}><ArrowUp size={15}/></Button>
              <Button type="button" isIconOnly title="Move down" aria-label={"Move " + step + " down"} isDisabled={i === steps.length - 1} onPress={() => move(i, 1)}><ArrowDown size={15}/></Button>
              <Button type="button" isIconOnly title="Remove step" aria-label={"Remove " + step} onPress={() => remove(i)}><Trash2 size={15}/></Button>
            </div>}
          </div>
          <div className={ui.stepFields}>
            <TextField label="Step title" aria-label={step + " title"} isRequired maxLength={200} value={fields.title ?? ""} onValueChange={v => change(key, "title", v)}/>
            <TextAreaField label="Instructions" aria-label={step + " instructions"} isRequired minRows={2} maxLength={4000} value={fields.instruction ?? ""} onValueChange={v => change(key, "instruction", v)}/>
            <ProcedureOptions label="Step options">
              {(["checklist", "warning", "escalation"] as const).map(field => {
                const label = { checklist: "Checklist", warning: "Warning", escalation: "Escalation instructions" }[field];
                return <TextField key={field} label={label} aria-label={step + " " + label} maxLength={1000} value={fields[field] ?? ""} onValueChange={v => change(key, field, v)}/>;
              })}
              {([["resourceVersionId", "Linked resource", resources], ["taskId", "Linked task", tasks]] as const).map(([field, label, items]) =>
                <ChoiceField key={field} label={label} aria-label={step + " " + label} value={fields[field] ?? ""} onValueChange={v => change(key, field, v)}
                  options={[{ value: "", label: "None" }, ...items.map(item => ({ value: item.id, label: item.name }))]}/>)}
            </ProcedureOptions>
          </div>
        </li>;
      })}</ol>
      <div className={ui.stepActions}>
        <Button type="button" className={ui.add} isDisabled={steps.length >= 30} onPress={add}><Plus size={16}/>Add step</Button>
        {removed && steps.length < 30 && <Button variant="light" type="button" onPress={undo}>Undo removal</Button>}
        {steps.length >= 30 && <span>30-step limit reached</span>}
      </div>
      <span className="sr-only" role="status">{announcement}</span>
    </div>
  </section>;
}
