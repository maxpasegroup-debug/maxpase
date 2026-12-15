"use client";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@client/components/ui/primitives";
import { niceJobsAction } from "@server/view-actions/ssr-function";
import styles from "./job-templates.module.css";

export type DraftBasics = {
  title: string; engagement: string; context: string | null; description: string | null; divisionIds: string[];
};
const engagements = {
  NOT_CONFIRMED: "Pending confirmation", PERFORMANCE_BASED: "Performance-based", PART_TIME_INCENTIVE: "Part-time / incentive-based",
  PART_TIME: "Part-time", FULL_TIME: "Full-time", CONTRACT: "Contract", INTERNSHIP: "Internship", INDEPENDENT_PARTNER: "Independent partner mission",
};

type BusinessArea = { id: string; name: string };
const maxBusinessAreas = 12;

function AddBusinessArea({ onAdd, disabled }: { onAdd: (area: BusinessArea) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return <>
    <Button type="button" size="sm" variant="bordered" className={styles.addArea} aria-haspopup="dialog"
      isDisabled={disabled} onPress={() => { setError(""); setOpen(true); }} startContent={<Plus size={15} aria-hidden="true"/>}>Add new</Button>
    <Modal isOpen={open} onOpenChange={next => { if (!pending) setOpen(next); }} placement="center" hideCloseButton>
      <ModalContent>
        <ModalHeader>Add business area</ModalHeader>
        <Form method="post" aria-busy={pending} onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          if (pending) return;
          const form = new FormData(event.currentTarget);
          form.set("realm", "jobs");
          form.set("operation", "add-business-area");
          setError("");
          startTransition(async () => {
            try {
              const result = await niceJobsAction({}, form);
              if (result.businessArea) {
                onAdd(result.businessArea);
                setOpen(false);
              } else setError(result.error ?? "We couldn’t add this business area. Please try again.");
            } catch {
              setError("We couldn’t add this business area. Please try again.");
            }
          });
        }}>
          <ModalBody>
            <TextField name="name" label="Business area name" autoFocus isRequired maxLength={160} isReadOnly={pending}/>
            {error && <Feedback tone="danger">{error}</Feedback>}
          </ModalBody>
          <ModalFooter>
            <Button type="button" variant="light" isDisabled={pending} onPress={() => setOpen(false)}>Cancel</Button>
            <SubmitButton color="primary" pending={pending} pendingLabel="Adding…">Add area</SubmitButton>
          </ModalFooter>
        </Form>
      </ModalContent>
    </Modal>
  </>;
}

export function JobDraftFields({ divisions, selectedDivision, initial, canAddBusinessArea }: {
  divisions: BusinessArea[]; selectedDivision?: string; initial?: DraftBasics; canAddBusinessArea: boolean;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [code, setCode] = useState("");
  const [areas, setAreas] = useState(initial?.divisionIds ?? divisions.filter(d => d.id === selectedDivision || divisions.length === 1).map(d => d.id));
  const [addedAreas, setAddedAreas] = useState<BusinessArea[]>([]);
  const choices = [...divisions, ...addedAreas.filter(area => !divisions.some(d => d.id === area.id))];
  const [engagement, setEngagement] = useState(initial?.engagement ?? "NOT_CONFIRMED");
  const [visibility, setVisibility] = useState("INTERNAL");
  const [context, setContext] = useState(initial?.context ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  return <div className={styles.formFields}>
    <section><h2>Job basics</h2><div className={styles.fieldGrid}>
      <TextField label="Job title" name="title" value={title} onValueChange={setTitle} isRequired maxLength={200} placeholder="e.g. Academic Advisor"/>
      {!initial && <TextField label="Job code" name="code" value={code} onValueChange={value => setCode(value.toUpperCase())} isRequired minLength={2} maxLength={40} pattern={'[A-Z0-9][A-Z0-9_\\-]{1,39}'} placeholder="e.g. ADVISOR-01" description="Use a unique code with letters, numbers, hyphens or underscores."/>}
    </div>
    <div className={styles.areas}>
      <div className={styles.areaTools}>
        <ChoiceField label="Business areas" name="divisionIds" placeholder="Select business areas" multiple required
          value={areas} onValueChange={(_, selected) => setAreas(selected.slice(0, maxBusinessAreas))}
          options={choices.map(area => ({
            value: area.id, label: area.name, disabled: areas.length >= maxBusinessAreas && !areas.includes(area.id),
          }))}/>
        {canAddBusinessArea && <AddBusinessArea disabled={areas.length >= maxBusinessAreas} onAdd={area => {
          setAddedAreas(previous => previous.some(d => d.id === area.id) ? previous : [...previous, area]);
          setAreas(previous => previous.includes(area.id) ? previous : [...previous, area.id]);
        }}/>}
      </div>
      <small>{areas.length >= maxBusinessAreas ? "12 selected. Remove an area to choose another." : "Choose up to 12 business areas."}</small>
    </div></section>
    <section><h2>Posting details</h2><div className={styles.fieldGrid}>
      {!initial && <ChoiceField label="Audience" name="visibility" value={visibility} onValueChange={setVisibility} options={[{value:"INTERNAL", label:"Internal"}, {value:"PUBLIC", label:"Public when published"}]}/>}
      <ChoiceField label="Engagement" name="engagement" value={engagement} onValueChange={setEngagement} options={Object.entries(engagements).map(([value,label]) => ({value,label}))}/>
      <TextField className={styles.full} label="Department or context (optional)" name="context" value={context} onValueChange={setContext} maxLength={500}/>
      <TextAreaField className={styles.full} label="Job description (optional)" name="description" value={description} onValueChange={setDescription} minRows={3} maxLength={4000} placeholder="Describe the role and its main responsibilities."/>
    </div></section>
  </div>;
}
