"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Layers3, Pencil, Plus } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { updateRegistryDetails } from "@server/view-actions/ssr-function";
import { navigationHref } from "@server/services/security/urls";
import styles from "./registry-card.module.css";

export type RegistryField = { name: string; label: string; value: string | null; type?: "url" | "textarea"; required?: boolean };
type Scope = { realm: string; companyId: string; divisionId?: string; brandId?: string };
type RecordKind = "company" | "brand";
type Draft = { expected?: string; fields: RegistryField[] };
type SaveResult = { error?: string; message?: string; stale?: boolean };

function RegistryForm({ kind, scope, draft, finish }: {
  kind: RecordKind | "create-brand"; scope: Scope; draft: Draft; finish: (message?: string, refresh?: boolean) => void;
}) {
  const [values, setValues] = useState(() => Object.fromEntries(draft.fields.map(field => [field.name, field.value ?? ""])));
  const [state, action, pending] = useActionState(async (_previous: SaveResult, form: FormData) => {
    const reply = await updateRegistryDetails({}, form);
    if (reply.message) finish(reply.message, true);
    return reply;
  }, {});
  const creating = kind === "create-brand";
  const formLabel = creating ? "Add brand" : kind === "company" ? "Edit company details" : "Edit brand details";
  return <Form method="post" className={styles.form} aria-label={formLabel} aria-busy={pending} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  }}>
    <HiddenField name="realm" value={scope.realm}/>
    <HiddenField name="kind" value={kind}/>
    <HiddenField name="companyId" value={scope.companyId}/>
    {scope.divisionId && <HiddenField name="divisionId" value={scope.divisionId}/>}
    {scope.brandId && <HiddenField name="brandId" value={scope.brandId}/>}
    {draft.expected && <HiddenField name="expected" value={draft.expected}/>}
    <div className={styles.fields}>{draft.fields.map((field, i) => {
      const props = {
        name: field.name, label: field.label, value: values[field.name], isRequired: field.required,
        autoFocus: i === 0, isReadOnly: pending,
        onValueChange: (value: string) => setValues(previous => ({ ...previous, [field.name]: value })),
      };
      return field.type === "textarea"
        ? <TextAreaField {...props} key={field.name} className={styles.wide} minRows={3} maxLength={2000}/>
        : <TextField {...props} key={field.name} type={field.type ?? "text"} maxLength={field.type === "url" ? 2048 : 160}/>;
    })}</div>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    <div className={styles.actions}>
      {state.stale
        ? <Button type="button" color="primary" className={styles.save} onPress={() => finish(undefined, true)}>Reload current details</Button>
        : <SubmitButton pending={pending} pendingLabel={creating ? "Adding brand…" : "Saving…"} className={styles.save}>
          {creating ? "Add brand" : "Save changes"}
        </SubmitButton>}
      <Button type="button" variant="bordered" className={styles.secondary} isDisabled={pending} onPress={() => finish()}>Cancel</Button>
    </div>
  </Form>;
}

function useRegistryEditor() {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const editButton = useRef<HTMLButtonElement>(null);
  const focusOnClose = useRef(false);
  useEffect(() => {
    if (!draft && !refreshing && focusOnClose.current) {
      focusOnClose.current = false;
      editButton.current?.focus();
    }
  }, [draft, refreshing]);
  function finish(message = "", refresh = false) {
    focusOnClose.current = true;
    setDraft(null);
    setNotice(message);
    if (refresh) startRefresh(() => router.refresh());
  }
  function open(next: Draft) {
    setNotice("");
    setDraft(next);
  }
  return { draft, open, finish, notice, refreshing, editButton };
}

export function BrandRegistryHeading({ scope, canCreate, fields }: {
  scope: Scope; canCreate: boolean; fields: RegistryField[];
}) {
  const { draft, open, finish, notice, refreshing, editButton } = useRegistryEditor();
  const formId = useId();
  return <>
    <header className={styles.sectionHeading}>
      <h2 id="registry-brands">Brands</h2>
      {canCreate && !draft && <Button ref={editButton} type="button" color="primary" size="sm" className={styles.save}
        aria-controls={formId} isDisabled={refreshing} onPress={() => open({ fields })}>
        <Plus size={16} aria-hidden="true"/>Add brand
      </Button>}
    </header>
    <div id={formId}>
      {canCreate && draft && <div className={styles.createPanel}>
        <h3>New brand</h3>
        <RegistryForm kind="create-brand" scope={scope} draft={draft} finish={finish}/>
      </div>}
    </div>
    {notice && <Feedback tone="success" className={styles.createdNotice}>{notice}</Feedback>}
  </>;
}

export function RegistryCard({ kind, title, fields, status, expected, scope }: {
  kind: RecordKind; title: string; fields: RegistryField[]; status?: string; expected: string | null; scope: Scope;
}) {
  const { draft, open, finish, notice, refreshing, editButton } = useRegistryEditor();
  const formId = useId(), titleId = useId();
  const Icon = kind === "company" ? Building2 : Layers3;
  const details = fields.filter(field => field.value && field.name !== "displayName" && field.name !== "name");
  return <article className={styles.card} aria-labelledby={titleId}>
    <header className={styles.header}>
      <div className={styles.identity}><span className={styles.icon}><Icon size={20} aria-hidden="true"/></span>
        <div><h3 id={titleId}>{title}</h3>{status && <span className={styles.status}>{status.slice(0, 1) + status.slice(1).toLowerCase()}</span>}</div>
      </div>
      {expected && !draft && <Button ref={editButton} type="button" variant="bordered" size="sm" className={styles.secondary}
        aria-label={kind === "brand" ? "Edit brand details for " + title : "Edit company details"} aria-controls={formId} isDisabled={refreshing}
        onPress={() => open({ expected, fields })}><Pencil size={15} aria-hidden="true"/>
        {kind === "company" ? "Edit company details" : "Edit brand"}</Button>}
    </header>
    <div id={formId}>{draft && expected
      ? <RegistryForm kind={kind} scope={scope} draft={draft} finish={finish}/>
      : details.length > 0 && <dl className={styles.details}>{details.map(field => {
        const href = field.type === "url" && /^https?:\/\//i.test(field.value!) ? navigationHref(field.value!) : undefined;
        return <div key={field.name} className={field.type === "textarea" ? styles.wide : undefined}>
          <dt>{field.label}</dt><dd>{href ? <Anchor href={href} target="_blank" rel="noopener noreferrer">{field.value}</Anchor> : field.value}</dd>
        </div>;
      })}</dl>}
    </div>
    {notice && <Feedback tone="success">{notice}</Feedback>}
  </article>;
}
