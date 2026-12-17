"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { participantStatusOptions } from "@client/lib/admission-tracker";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import styles from "./admission-tracker.module.css";

export function ProgrammeFilter({ base, selected, options }: {
  base: string; selected: string; options: { value: string; label: string }[];
}) {
  const router = useRouter();
  const [pending, navigate] = useTransition();
  return <ChoiceField aria-label="Filter admissions by programme" value={selected} disabled={pending}
    options={[{ value: "", label: "All programmes" }, ...options]} onValueChange={value => {
      const url = new URL(base, window.location.origin);
      if (value) url.searchParams.set("programmeId", value);
      navigate(() => router.push(url.pathname + url.search, { scroll: false }));
    }}/>;
}

type RecordDetails = { id: string; name: string; phone: string | null; email: string | null; notes: string | null; status: string; revision: number };
export function TrackerParticipantForm({ realm, requestId, programmes, programmeId, record, cancelHref }: {
  realm: string; requestId: string; programmes: { id: string; name: string }[]; programmeId: string;
  record?: RecordDetails; cancelHref: string;
}) {
  const router = useRouter();
  const [state, save, pending] = useActionState(async (previous: ApplicationActionState, form: FormData) => {
    const result = await applicationAction(previous, form);
    if (result.success) {
      const url = new URL(cancelHref, window.location.origin);
      const selected = String(form.get("programmeId"));
      if (!record || selected !== programmeId) {
        url.searchParams.set("programmeId", selected);
        url.searchParams.delete("participantAfter");
      }
      url.searchParams.set("savedAdmission", record ? "updated" : "added");
      router.replace(url.pathname + url.search);
      router.refresh();
    }
    return result;
  }, {});
  return <Form method="post" className={`nj-form ${styles.form}`} onSubmit={event => {
    event.preventDefault();
    if (pending || state.success) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => save(form));
  }}>
    <HiddenField name="realm" value={realm}/><HiddenField name="operation" value="TRACKER_PARTICIPANT"/>
    <HiddenField name="intent" value={record ? "update" : "create"}/>
    {record ? <><HiddenField name="id" value={record.id}/><HiddenField name="revision" value={record.revision}/></>
      : <HiddenField name="requestId" value={requestId}/>}
    <section className={styles.group} aria-labelledby="admission-details">
      <h2 id="admission-details">Admission details</h2>
      <TextField name="name" label="Learner name" defaultValue={record?.name} isRequired maxLength={160}/>
      <div className={styles.pair}>
        <ChoiceField name="programmeId" label="Programme" placeholder="Choose a programme" required defaultValue={programmeId}
          options={programmes.map(p => ({ label: p.name, value: p.id }))}/>
        <ChoiceField name="status" label="Admission status" required defaultValue={record?.status ?? "ENQUIRY"} options={participantStatusOptions}/>
      </div>
    </section>
    <section className={styles.group} aria-labelledby="admission-contact">
      <h2 id="admission-contact">Contact and follow-up <small>Optional</small></h2>
      <div className={styles.pair}>
        <TextField name="phone" type="tel" label="Phone number" defaultValue={record?.phone ?? ""} maxLength={40}/>
        <TextField name="email" type="email" label="Email address" defaultValue={record?.email ?? ""} maxLength={254}/>
      </div>
      <TextAreaField name="notes" label="Follow-up notes" defaultValue={record?.notes ?? ""} maxLength={2000} minRows={2}/>
    </section>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    <div className={styles.formActions}><SubmitButton color="primary" className="button" pending={pending} isDisabled={!!state.success}>
      {record ? "Save changes" : "Save admission"}</SubmitButton><Link href={cancelHref}>Cancel</Link></div>
  </Form>;
}

type CreditRole = { id: string; title: string; person: string; incentive: string; amountINR: string | null };
export function ConfirmAdmissionForm({ realm, record, options, back }: {
  realm: string; record: { id: string; revision: number }; options: CreditRole[]; back: string;
}) {
  const router = useRouter();
  const [selected, select] = useState(options.length === 1 ? options[0].id : "");
  const role = options.find(item => item.id === selected);
  const [state, action, pending] = useActionState(async (previous: ApplicationActionState, form: FormData) => {
    const result = await applicationAction(previous, form);
    if (result.success) { router.replace(back); router.refresh(); }
    return result;
  }, {});
  return <Form action={action} className={styles.form}>
    <h2>Confirm admission</h2>
    <HiddenField name="realm" value={realm}/><HiddenField name="operation" value="CONFIRM_TRACKER_ADMISSION"/>
    <HiddenField name="id" value={record.id}/><HiddenField name="revision" value={record.revision}/>
    <p>Confirm the enrolment and credit the incentive to {options[0].person}’s wallet.</p>
    {options.length > 1 ? <ChoiceField label="Assigned role" name="assignmentId" required value={selected} onValueChange={select}
      placeholder="Choose a role" options={options.map(item => ({ value: item.id, label: item.title }))}/> : <HiddenField name="assignmentId" value={selected}/>}
    {role && <p><strong>{role.title}</strong><br/>{role.incentive}</p>}
    <div className={styles.pair}>
      <TextField name="admissionReference" label="Official admission reference" maxLength={100} isRequired/>
      {role?.amountINR ? <div><strong>Incentive</strong><p>₹{role.amountINR}</p><HiddenField name="amountINR" value={role.amountINR}/></div>
        : <TextField key={selected} name="amountINR" label="Agreed admission incentive (₹)" inputMode="decimal" maxLength={14} isRequired/>}
    </div>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    <SubmitButton color="primary" pending={pending} isDisabled={!role || !!state.success}>Confirm and credit wallet</SubmitButton>
  </Form>;
}
