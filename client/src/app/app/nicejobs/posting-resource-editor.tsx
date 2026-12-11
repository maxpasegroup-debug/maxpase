"use client";

import type { PostingResource } from "@server/services/nicejobs/admin-posting";
import { Button } from "@client/components/ui/primitives";
import { NativeSelect, TextField } from "@client/components/ui/form-fields";
import { ContentUpload } from "./content-upload";
import styles from "./job-templates.module.css";

type Props = { base: string; division: string; roleId: string; resources: PostingResource[];
  onChange: (update: (items: PostingResource[]) => PostingResource[]) => void };

export function PostingResourceEditor({ base, division, roleId, resources, onChange }: Props) {
  function add(kind: PostingResource["kind"]) {
    const fields = { id: crypto.randomUUID(), title: "", category: "Resource" as const };
    onChange(items => [...items, kind === "file" ? { ...fields, kind, fileId: "" } : { ...fields, kind, url: "" }]);
  }
  function edit(id: string, update: (item: PostingResource) => PostingResource) {
    onChange(items => items.map(item => item.id === id ? update(item) : item));
  }
  return <div className={styles.postingResources}><h4>Job resources</h4>
    <small>Available to people who accept an offer for this job.</small>
    {resources.map((item, i) => <fieldset key={item.id} className={styles.postingResource}>
      <legend>{item.kind === "link" ? "Link" : "File"} {i + 1}</legend>
      <div className={styles.fieldGrid}>
        <TextField label="Resource title" maxLength={200} value={item.title} isRequired
          onValueChange={title => edit(item.id, current => ({ ...current, title }))}/>
        <label className={styles.postingSelect}>Category
          <NativeSelect value={item.category} onChange={event => {
            const category = event.target.value as PostingResource["category"];
            edit(item.id, current => ({ ...current, category }));
          }}>{["Resource", "Training material", "Marketing material"].map(value => <option key={value}>{value}</option>)}</NativeSelect>
        </label>
        {item.kind === "link" && <TextField className={styles.full} type="url" label="Web link" placeholder="https://" maxLength={2000}
          isRequired value={item.url} onValueChange={url => edit(item.id, current => current.kind === "link" ? { ...current, url } : current)}/>}
      </div>
      {item.kind === "file" && (item.fileId ? <small>File attached</small> :
        <ContentUpload key={division} realm="jobs" base={base} organizationId={division} postingRoleId={roleId}
          legend="Upload job file" successMessage="File attached to this job." onUpload={file =>
            edit(item.id, current => current.kind === "file" ? { ...current, title: current.title || file.filename, fileId: file.id } : current)}/>)}
      <Button type="button" variant="light" onPress={() => onChange(items => items.filter(row => row.id !== item.id))}>Remove resource</Button>
    </fieldset>)}
    <div className={styles.postingActions}>
      <Button type="button" variant="bordered" isDisabled={resources.length >= 30} onPress={() => add("link")}>Add link</Button>
      <Button type="button" variant="bordered" isDisabled={resources.length >= 30} onPress={() => add("file")}>Add file</Button>
    </div>
  </div>;
}
