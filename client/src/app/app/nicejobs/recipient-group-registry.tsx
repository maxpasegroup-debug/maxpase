"use client";

import { Building2, GitBranch, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useId, useRef, useState, useTransition } from "react";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { updateRegistryDetails } from "@server/view-actions/ssr-function";
import type { recipientGroupDirectory } from "@server/services/nicejobs/recipient-groups";
import styles from "./registry-card.module.css";

type Directory = Awaited<ReturnType<typeof recipientGroupDirectory>>;
type Action = { kind: "create-company-group" | "create-division-group" | "archive-company-group" | "archive-division-group"; id: string; name: string };
type Scope = { companyId: string; realm: string; divisionId?: string };

export function RecipientGroupRegistry({ directory, scope }: { directory: Directory; scope: Scope }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Action | null>(null);
  const [notice, setNotice] = useState("");
  const [refreshing, refresh] = useTransition();
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const formId = useId();
  function start(action: Action) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setNotice("");
    setEditing(action);
  }
  function close(saved?: string) {
    setEditing(null);
    if (saved) {
      setNotice(saved);
      try { localStorage.setItem("nicejobs.recipient-groups." + scope.companyId, String(Date.now())); } catch { /* Storage is optional. */ }
      refresh(() => router.refresh());
      heading.current?.focus();
    } else trigger.current?.focus();
  }
  function control(kind: Action["kind"], id: string, name: string, label: string) {
    const selected = editing?.id === id && editing.kind === kind;
    return <Button size="sm" type="button" className={kind === "create-company-group" ? styles.save : styles.secondary}
      aria-label={kind.startsWith("archive") ? label + " " + name : label}
      aria-expanded={selected} aria-controls={selected ? formId : undefined} isDisabled={refreshing || Boolean(editing && !selected)}
      onPress={() => start({ kind, id, name })}>{kind.startsWith("create") && <Plus size={15} aria-hidden="true"/>}{label}</Button>;
  }
  const divisionNames = new Map(directory.divisions.map(division => [division.id, division.name]));
  function editor(id: string) {
    return editing?.id === id && <RecipientGroupForm key={editing.kind + id} id={formId} editing={editing} scope={scope} directory={directory} close={close}/>;
  }
  return <section aria-labelledby="registry-audiences">
    <header className={styles.sectionHeading}><h2 id="registry-audiences" tabIndex={-1} ref={heading}>Message recipient groups</h2>
      {directory.canManage && <div className={styles.actions}>
        {control("create-company-group", "new-company", "", "Add company group")}
        {control("create-division-group", "new-division", "", "Add division group")}
      </div>}
    </header>
    <p className={styles.scopeNote}>Choose which divisions’ participants receive a NICEJOBS message.</p>
    {editor("new-company")}{editor("new-division")}
    {notice && <Feedback tone="success" className={styles.createdNotice}>{notice}</Feedback>}
    {directory.groups.length ? <ul className={styles.list}>{directory.groups.map(group => {
      const company = group.kind === "COMPANY";
      const Icon = company ? Building2 : GitBranch;
      return <li key={group.id} className={styles.card}>
        <header className={styles.header}>
          <div className={styles.identity}><span className={styles.icon}><Icon size={20} aria-hidden="true"/></span>
            <div><span className={styles.status}>{company ? "Company audience" : "Division audience"}</span><h3>{group.name}</h3></div></div>
          {directory.canManage && control(company ? "archive-company-group" : "archive-division-group", group.id, group.name, "Remove")}
        </header>
        <p className={styles.scopeNote}>Participants in {group.divisionIds.map(id => divisionNames.get(id)).join(", ")}</p>
        {editor(group.id)}
      </li>;
    })}</ul> : <p className={styles.card}>No saved recipient groups in this scope.</p>}
  </section>;
}

function RecipientGroupForm({ id, editing, scope, directory, close }: { directory: Directory; id: string; editing: Action; scope: Scope; close: (message?: string) => void }) {
  const creating = editing.kind.startsWith("create");
  const type = editing.kind.endsWith("company-group") ? "company" : "division";
  const title = creating ? "New " + type + " group" : "Remove " + editing.name + "?";
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>(directory.divisions.length === 1 ? [directory.divisions[0].id] : []);
  const [reply, submit, pending] = useActionState(async (_: { error?: string }, data: FormData) => {
    const state = await updateRegistryDetails({}, data);
    if (state.message) close(state.message);
    return state;
  }, {});
  return <Form id={id} aria-label={title} action={submit} className={styles.organizationForm}>
    <h3>{title}</h3>
    <HiddenField name="kind" value={editing.kind}/>
    <HiddenField name="realm" value={scope.realm}/>
    <HiddenField name="companyId" value={scope.companyId}/>
    {scope.divisionId && <HiddenField name="divisionId" value={scope.divisionId}/>}
    {creating ? <><TextField label="Group name" name="name" value={name} onValueChange={setName} maxLength={160} isRequired autoFocus isReadOnly={pending}/>
      {directory.companyWide ? <fieldset className={styles.groupMembers}><legend>Include participants from</legend>
        {directory.divisions.map(d => <Checkbox key={d.id} isSelected={selected.includes(d.id)} isDisabled={pending}
          onValueChange={checked => setSelected(previous => checked ? [...previous, d.id] : previous.filter(id => id !== d.id))}>{d.name}</Checkbox>)}
      </fieldset> : <ChoiceField label="Include participants from" value={selected[0] ?? ""} required disabled={pending}
        onValueChange={id => setSelected(id ? [id] : [])} options={directory.divisions.map(d => ({value:d.id, label:d.name}))}/>}
      {selected.map(id => <HiddenField key={id} name="recipientDivision" value={id}/>)}
      </> :
      <><HiddenField name="targetId" value={editing.id}/><p>This group will disappear from the message composer. Published messages keep their original audience.</p></>}
    {reply.error && <Feedback tone="danger">{reply.error}</Feedback>}
    <div className={styles.actions}>
      <SubmitButton className={creating ? styles.save : styles.remove} isDisabled={creating && !selected.length} pending={pending} pendingLabel={creating ? "Adding…" : "Removing…"}>
        {creating ? "Add " + type + " group" : "Confirm removal"}</SubmitButton>
      <Button type="button" className={styles.secondary} isDisabled={pending} autoFocus={!creating} onPress={() => close()}>Cancel</Button>
    </div>
  </Form>;
}
