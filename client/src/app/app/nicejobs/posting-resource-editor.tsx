"use client";

import type { PostingResource } from "@server/services/nicejobs/admin-posting";
import type { PostingLibraryChoice } from "@server/services/nicejobs/posting-resources";
import { Button } from "@client/components/ui/primitives";
import { NativeSelect, TextField } from "@client/components/ui/form-fields";
import { ContentUpload } from "./content-upload";
import styles from "./job-templates.module.css";

type Props = { base: string; division: string; roleId: string; resources: PostingResource[]; library: PostingLibraryChoice[];
  onChange: (update: (items: PostingResource[]) => PostingResource[]) => void };

export function PostingResourceEditor({ base, division, roleId, resources, library, onChange }: Props) {
  const choices = library.filter(item => !item.divisionId || item.divisionId === division);
  function add(kind: "file" | "link") {
    const fields = { id: crypto.randomUUID(), title: "", category: "Resource" as const };
    onChange(items => [...items, kind === "file" ? { ...fields, kind, fileId: "" } : { ...fields, kind, url: "" }]);
  }
  function edit(id: string, update: (item: PostingResource) => PostingResource) {
    onChange(items => items.map(item => item.id === id ? update(item) : item));
  }
  return <details className={styles.optionalFields}><summary>Link training resources{resources.length > 0 && ` (${resources.length})`}</summary>
    <div className={styles.postingResources}>
    <label className={styles.postingSelect}>Training library
      <NativeSelect id={roleId + "-library"} value="" disabled={!choices.length || resources.length >= 30} onChange={event => {
        const source = choices.find(row => row.contentId === event.target.value);
        if (source) onChange(items => [...items, { id: crypto.randomUUID(), kind: "library", category: "Training material", title: source.title, contentId: source.contentId }]);
      }}>
        <option value="">{choices.length ? "Choose a published resource" : "No published resources in this area"}</option>
        {choices.map(source => <option key={source.contentId} value={source.contentId}
          disabled={resources.some(item => item.kind === "library" && item.contentId === source.contentId)}>{source.title}</option>)}
      </NativeSelect>
    </label>
    <small>Linked materials appear in My Training after a participant accepts this role.</small>
    {resources.map((item, i) => item.kind === "library" ? <div className={styles.linkedMaterial} key={item.id}>
      <span>{choices.find(row => row.contentId === item.contentId)?.title ?? item.title + " (unavailable)"}</span>
      <Button id={item.id + "-remove"} type="button" variant="light" aria-label={"Remove " + item.title} onPress={() => onChange(items => items.filter(row => row.id !== item.id))}>Remove</Button>
    </div> : <fieldset key={item.id} className={styles.postingResource}>
      <legend>{item.kind === "link" ? "Link" : "File"} {i + 1}</legend>
      <div className={styles.fieldGrid}>
        <TextField id={item.id + "-title"} label="Resource title" maxLength={200} value={item.title} isRequired
          onValueChange={title => edit(item.id, current => ({ ...current, title }))}/>
        <label className={styles.postingSelect}>Category
          <NativeSelect value={item.category} onChange={event => {
            const category = event.target.value as PostingResource["category"];
            edit(item.id, current => current.kind === "library" ? current : { ...current, category });
          }}>{["Resource", "Training material", "Marketing material"].map(value => <option key={value}>{value}</option>)}</NativeSelect>
        </label>
        {item.kind === "link" && <TextField id={item.id + "-url"} className={styles.full} type="url" label="Web link" placeholder="https://" maxLength={2000}
          isRequired value={item.url} onValueChange={url => edit(item.id, current => current.kind === "link" ? { ...current, url } : current)}/>}
      </div>
      {item.kind === "file" && (item.fileId ? <small>File attached</small> :
        <div id={item.id + "-file"} tabIndex={-1}><ContentUpload key={division} realm="jobs" base={base} organizationId={division} postingRoleId={roleId}
          legend="Upload job file" successMessage="File attached to this job." onUpload={file =>
            edit(item.id, current => current.kind === "file" ? { ...current, title: current.title || file.filename, fileId: file.id } : current)}/></div>)}
      <Button type="button" variant="light" onPress={() => onChange(items => items.filter(row => row.id !== item.id))}>Remove resource</Button>
    </fieldset>)}
    <div className={styles.postingActions}>
      <Button type="button" variant="bordered" isDisabled={resources.length >= 30} onPress={() => add("link")}>Add link</Button>
      <Button type="button" variant="bordered" isDisabled={resources.length >= 30} onPress={() => add("file")}>Add file</Button>
    </div>
  </div></details>;
}
