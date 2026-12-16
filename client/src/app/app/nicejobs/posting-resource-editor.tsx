"use client";

import type { PostingResource } from "@server/services/nicejobs/admin-posting";
import type { PostingLibraryChoice } from "@server/services/nicejobs/posting-resources";
import { Button } from "@client/components/ui/primitives";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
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
  function categoryField(item: PostingResource) {
    return <ChoiceField label="Category" value={item.category} options={["Resource", "Training material", "Marketing material"].map(label => ({ label }))}
      onValueChange={value => edit(item.id, current => ({ ...current, category: value as PostingResource["category"] }))}/>;
  }
  return <details className={styles.optionalFields}><summary>Job materials{resources.length > 0 && ` (${resources.length})`}</summary>
    <div className={styles.postingResources}>
    <div id={roleId + "-library"}>
      <ChoiceField label="Resource library" value="" disabled={!choices.length || resources.length >= 30}
        placeholder={choices.length ? "Choose a published resource" : "No published resources in this area"}
        options={choices.map(source => ({ value: source.contentId, label: source.title,
          disabled: resources.some(item => item.kind === "library" && item.contentId === source.contentId) }))}
        onValueChange={value => {
          const source = choices.find(row => row.contentId === value);
          if (source) onChange(items => [...items, { id: crypto.randomUUID(), kind: "library", category: "Training material", title: source.title, contentId: source.contentId }]);
        }}/>
    </div>
    <small>Participants can open these in Job materials after accepting this role. Anything marked Training material also appears in My Training.</small>
    {resources.map((item, i) => item.kind === "library" ? <div className={styles.linkedMaterial} key={item.id}>
      <span>{choices.find(row => row.contentId === item.contentId)?.title ?? item.title + " (unavailable)"}</span>
      {categoryField(item)}
      <Button id={item.id + "-remove"} type="button" variant="light" aria-label={"Remove " + item.title} onPress={() => onChange(items => items.filter(row => row.id !== item.id))}>Remove</Button>
    </div> : <fieldset key={item.id} className={styles.postingResource}>
      <legend>{item.kind === "link" ? "Link" : "File"} {i + 1}</legend>
      <div className={styles.fieldGrid}>
        <TextField id={item.id + "-title"} label="Resource title" maxLength={200} value={item.title} isRequired
          onValueChange={title => edit(item.id, current => ({ ...current, title }))}/>
        {categoryField(item)}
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
