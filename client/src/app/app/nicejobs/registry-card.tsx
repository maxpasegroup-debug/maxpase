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
import { DirectoryDelete } from "./directory-delete";

export type RegistryField = { name: string; label: string; value: string | null; type?: "url" | "textarea"; required?: boolean };
type Scope = { realm: string; companyId: string; divisionId?: string; brandId?: string; recordId?: string };
type RecordKind = "company" | "independent-company" | "brand";
const createLabels = {
  "create-brand": { section: "Brands", action: "Add brand", title: "New brand" },
  "create-independent-company": { section: "Companies", action: "Create company", title: "New independent company" },
  "create-division": { section: "Divisions", action: "Create division", title: "New division" },
} as const;
type CreateKind = keyof typeof createLabels;
type Draft = { expected?: string; fields: RegistryField[] };
type SaveResult = { error?: string; message?: string; stale?: boolean };

function RegistryForm({ kind, scope, draft, finish }: {
  kind: RecordKind | CreateKind; scope: Scope; draft: Draft; finish: (message?: string, refresh?: boolean) => void;
}) {
  const [archive, setArchive] = useState(false);
  const [values, setValues] = useState(() => Object.fromEntries(draft.fields.map(field => [field.name, field.value ?? ""])));
  const [state, action, pending] = useActionState(async (_previous: SaveResult, form: FormData) => {
    const reply = await updateRegistryDetails({}, form);
    if (reply.message) finish(reply.message, true);
    return reply;
  }, {});
  const saveLabel = archive ? "Confirm archive" : kind in createLabels ? createLabels[kind as CreateKind].action : "Save changes";
  const formLabel = kind.startsWith("create-") || archive ? saveLabel : kind === "brand" ? "Edit brand details" : "Edit company details";
  return <Form method="post" className={styles.form} aria-label={formLabel} aria-busy={pending} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  }}>
    <HiddenField name="realm" value={scope.realm}/>
    <HiddenField name="kind" value={archive ? "archive-independent-company" : kind}/>
    <HiddenField name="companyId" value={scope.companyId}/>
    {scope.divisionId && <HiddenField name="divisionId" value={scope.divisionId}/>}
    {scope.brandId && <HiddenField name="brandId" value={scope.brandId}/>}
    {scope.recordId && <HiddenField name="recordId" value={scope.recordId}/>}
    {draft.expected && <HiddenField name="expected" value={draft.expected}/>}
    {archive ? <p>Archive <strong>{draft.fields.find(field => field.name === "name")?.value}</strong> and remove it from the company directory?</p> :
    <div className={styles.fields}>{draft.fields.map((field, i) => {
      const props = {
        name: field.name, label: kind === "create-independent-company" && !field.required ? field.label + " (optional)" : field.label,
        value: values[field.name], isRequired: field.required,
        autoFocus: i === 0, isReadOnly: pending,
        onValueChange: (value: string) => setValues(previous => ({ ...previous, [field.name]: value })),
      };
      return field.type === "textarea"
        ? <TextAreaField {...props} key={field.name} className={styles.wide} minRows={3} maxLength={2000}/>
        : <TextField {...props} key={field.name} type={field.type ?? "text"} maxLength={field.type === "url" ? 2048 : 160}/>;
    })}</div>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    <div className={styles.actions}>
      {state.stale
        ? <Button type="button" color="primary" className={styles.save} onPress={() => finish(undefined, true)}>Reload current details</Button>
        : <SubmitButton pending={pending} pendingLabel="Saving…" className={archive ? styles.archiveConfirm : styles.save}>
          {saveLabel}
        </SubmitButton>}
      <Button type="button" variant="bordered" className={styles.secondary} isDisabled={pending} onPress={() => finish()}>Cancel</Button>
      {kind === "independent-company" && !archive && !state.stale && <Button type="button" variant="light" className={styles.archiveAction}
        isDisabled={pending} onPress={() => setArchive(true)}>Archive company</Button>}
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

export function RegistryHeading({ scope, canCreate, fields, kind, description }: {
  scope: Scope; canCreate: boolean; fields: RegistryField[]; kind: CreateKind; description: string;
}) {
  const { draft, open, finish, notice, refreshing, editButton } = useRegistryEditor();
  const formId = useId();
  const labels = createLabels[kind];
  return <>
    <header className={styles.sectionHeading}>
      <div><h2 id={"registry-" + labels.section.toLowerCase()}>{labels.section}</h2>
        <p className={styles.scopeNote}>{description}</p></div>
      {canCreate && !draft && <Button ref={editButton} type="button" color="primary" size="sm" className={styles.save}
        aria-controls={formId} isDisabled={refreshing} onPress={() => open({ fields })}>
        <Plus size={16} aria-hidden="true"/>{labels.action}
      </Button>}
    </header>
    <div id={formId}>
      {canCreate && draft && <div className={styles.createPanel}>
        <h3>{labels.title}</h3>
        <RegistryForm kind={kind} scope={scope} draft={draft} finish={finish}/>
      </div>}
    </div>
    {notice && <Feedback tone="success" className={styles.createdNotice}>{notice}</Feedback>}
  </>;
}

export function RegistryCard({ kind, title, fields, status, expected, scope, subtitle, canDelete }: {
  kind: RecordKind; title: string; fields: RegistryField[]; status?: string; expected: string | null; scope: Scope; subtitle?: string; canDelete?: boolean;
}) {
  const { draft, open, finish, notice, refreshing, editButton } = useRegistryEditor();
  const formId = useId(), titleId = useId();
  const Icon = kind === "brand" ? Layers3 : Building2;
  const details = fields.filter(field => field.value && field.name !== "displayName" && field.name !== "name");
  return <article className={styles.card} aria-labelledby={titleId}>
    <header className={styles.header}>
      <div className={styles.identity}><span className={styles.icon} data-entity={kind}><Icon size={20} aria-hidden="true"/></span>
        <div><h3 id={titleId}>{title}</h3>{subtitle && <div className={styles.status}>{subtitle}</div>}
          {status && <span className={styles.status}>{status.slice(0, 1) + status.slice(1).toLowerCase()}</span>}</div>
      </div>
      {expected && !draft && <div className={styles.actions}><Button ref={editButton} type="button" variant="bordered" size="sm" className={styles.secondary}
        aria-label={(kind === "brand" ? "Edit brand details for " : "Edit company details for ") + title} aria-controls={formId} isDisabled={refreshing}
        onPress={() => open({ expected, fields })}><Pencil size={15} aria-hidden="true"/>
        {kind === "brand" ? "Edit brand" : "Edit company details"}</Button>
        {canDelete && scope.brandId && <DirectoryDelete type="brand" id={scope.brandId} name={title} expected={expected} scope={scope}/>}
      </div>}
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
