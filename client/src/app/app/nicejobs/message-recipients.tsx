"use client";

import { Building2, BriefcaseBusiness, Layers, Network, ContactRound, UserRound, UsersRound } from "lucide-react";
import { useState } from "react";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Anchor } from "@client/components/ui/navigation";
import { Radio, RadioGroup } from "@client/components/ui/primitives";
import type { KnowledgeChoices } from "./knowledge-form";
import styles from "./resource-library.module.css";

type Values = Record<string, unknown>;
type Choice = {id: string; name: string};
const clearTargets = {recipientUserId:"", jobId:"", jobVersionId:"", assignmentId:"", managerId:"", recipientGroupId:""};
const options = (rows: Choice[]) => rows.map(row => ({value:row.id, label:row.name}));

function RecipientPicker({label, rows, id, change}: {
  label:string; rows:Choice[]; id:string; change:(id:string)=>void;
}) {
  const [search,setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const matching = rows.filter(row => row.id === id || row.name.toLocaleLowerCase().includes(term));
  return <>
    {rows.length > 15 && <TextField type="search" label={"Find a "+label.toLowerCase()} value={search}
      onValueChange={setSearch}/>}
    <ChoiceField label={label} required placeholder={"Choose a "+label.toLowerCase()} options={options(matching)}
      value={id} onValueChange={change}/>
    {term && !matching.length && <p className={styles.hint}>No matches. Try another name.</p>}
  </>;
}

export function MessageRecipients({choices, scope, base, values, update}: {
  choices: KnowledgeChoices; scope?: string; base: string; values: Values; update: (fields: Values) => void;
}) {
  const organizations = choices.organizations.filter(org => !scope || org.id === scope);
  const company = organizations.find(org => org.id === choices.companyId);
  const divisions = organizations.filter(org => org.id !== choices.companyId);
  const groups = (choices.recipientGroups ?? []).filter(group => !scope || group.organizationId === scope);
  const audience = String(values.audience ?? "");
  const organization = String(values.organizationId ?? "");
  const job = audience === "JOB" || audience === "JOB_VERSION";
  const group = audience === "RECIPIENT_GROUP" || audience === "MANAGER_GROUP";
  const category = job ? "JOB" : group ? "GROUP" : audience;
  const categories = [
    {value:"COMPANY", label:"Company", Icon:Building2, available:!!company},
    {value:"DIVISION", label:"Division", Icon:Network, available:!!divisions.length},
    {value:"JOB", label:"Specific job", Icon:BriefcaseBusiness, available:!!divisions.length},
    {value:"REGISTERED_USER", label:"Registered participant", Icon:ContactRound, available:!!choices.registrationDivisionId && (!scope || scope === choices.registrationDivisionId)},
    {value:"ASSIGNMENT", label:"Job participant", Icon:UserRound, available:!!divisions.length},
    {value:"GROUP", label:"Group", Icon:Layers, available:true},
  ];

  function changeAudience(next: string) {
    const division = divisions.find(d => d.id === organization) ?? (divisions.length === 1 ? divisions[0] : undefined);
    const organizationId = next === "REGISTERED_USER" ? choices.registrationDivisionId : next === "COMPANY" ? company?.id : next === "RECIPIENT_GROUP" ? "" : division?.id;
    update({...clearTargets, ...(next === "REGISTERED_USER" && {relatedVersionId:""}), audience:next, organizationId:organizationId ?? ""});
  }

  const forDivision = (row: {divisionIds: string[]}) => row.divisionIds.includes(organization);
  const target = job ? (audience === "JOB" ? {key:"jobId",label:"Job",rows:choices.jobs.filter(forDivision)}
    : {key:"jobVersionId",label:"Job version",rows:choices.jobVersions.filter(forDivision)})
    : audience === "ASSIGNMENT" ? {key:"assignmentId",label:"Participant",rows:choices.workers.filter(w => w.divisionId === organization)}
    : audience === "MANAGER_GROUP" ? {key:"managerId",label:"Manager",rows:choices.managers.filter(forDivision)} : undefined;
  const selectedGroup = groups.find(g => g.id === values.recipientGroupId);
  const groupUrl = base + "?" + new URLSearchParams({view:"founder-companies",companyId:choices.companyId,registrySection:"audiences"});

  return <section className={styles.recipientCard} aria-label="Recipients">
    <h2><UsersRound size={18} aria-hidden="true"/>Recipients</h2>
    <RadioGroup label="Send to" name="messageAudience" isRequired value={category || null} classNames={{wrapper:styles.recipientTypes}}
      onValueChange={next => changeAudience(next === "GROUP" ? "RECIPIENT_GROUP" : next)}>
      {categories.filter(c => c.available).map(({value,label,Icon}) => <Radio key={value} value={value}
        classNames={{base:styles.recipientType, label:styles.typeLabel}}>
        <Icon size={16} aria-hidden="true"/>{label}
      </Radio>)}
    </RadioGroup>
    {audience === "COMPANY" && company && <p className={styles.coverage}>Company-wide · <strong>{company.name}</strong></p>}
    {group && divisions.length > 0 && <ChoiceField label="Group type" value={audience} onValueChange={changeAudience}
      options={[{value:"RECIPIENT_GROUP",label:"Saved group"},{value:"MANAGER_GROUP",label:"Manager’s team"}]}/>}
    {audience === "REGISTERED_USER" ? <>
      <RecipientPicker key="registered" label="Registered participant" rows={choices.registered ?? []}
        id={String(values.recipientUserId ?? "")} change={id => update({recipientUserId:id})}/>
      <p className={styles.hint}>{choices.registered?.length ? "Delivered to this person’s account inbox, including before their first job." : "No registered participants are available."}</p>
    </> : audience === "RECIPIENT_GROUP" ? <>
      <ChoiceField label="Saved group" required placeholder="Choose a group" value={String(values.recipientGroupId ?? "")}
        options={options(groups)} onValueChange={id => update({recipientGroupId:id, organizationId:groups.find(g => g.id === id)?.organizationId ?? ""})}/>
      {selectedGroup && <p className={styles.hint}>Includes {selectedGroup.divisionIds.map(id => choices.organizations.find(org => org.id === id)?.name ?? "an included division").join(", ")}.</p>}
      {Boolean(values.recipientGroupId) && !selectedGroup && <p className={styles.hint}>This group is unavailable. Choose a group to save this draft.</p>}
      {groups.length === 0 && <p className={styles.hint}>No saved groups are available.</p>}
      <Anchor className={styles.groupLink} href={groupUrl} target="_blank" rel="noopener noreferrer">Manage recipient groups (opens in a new tab)</Anchor>
    </> : audience && audience !== "COMPANY" && <>
      <ChoiceField label="Division" required placeholder="Choose a division" options={options(divisions)} value={organization}
        onValueChange={id => update({...clearTargets, organizationId:id})}/>
      {job && organization && <ChoiceField label="Job coverage" value={audience} onValueChange={changeAudience}
        options={[{value:"JOB",label:"All versions of a job"},{value:"JOB_VERSION",label:"One job version"}]}/>}
      {target && organization && <>
        <RecipientPicker key={organization+":"+target.key} label={target.label} rows={target.rows}
          id={String(values[target.key] ?? "")} change={id => update({[target.key]:id})}/>
        {target.rows.length === 0 && <p className={styles.hint}>{target.key === "assignmentId" ? "No active participant assignments in this division."
          : target.key === "managerId" ? "No managers available in this division." : "No published jobs available in this division."}</p>}
      </>}
    </>}
  </section>;
}
