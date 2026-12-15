"use client";

import { useState, type ReactNode } from "react";
import { NativeSelect } from "@client/components/ui/form-fields";
import styles from "./job-template-details.module.css";

export type JobSetupSection = {
  id: string;
  label: string;
  group: "Posting" | "Hiring" | "Training";
  content: ReactNode;
};

export function JobSetupPicker({ sections, initialEditor }: { sections: JobSetupSection[]; initialEditor?: string }) {
  const first = sections.find(section => section.id === initialEditor) ?? sections[0];
  const [activeId, setActiveId] = useState(first.id);
  const [visited, setVisited] = useState<string[]>([first.id]);
  const groups = [...new Set(sections.map(section => section.group))];

  function selectSection(id: string) {
    setActiveId(id);
    setVisited(previous => previous.includes(id) ? previous : [...previous, id]);
    const url = new URL(window.location.href);
    url.searchParams.set("section", "setup");
    url.searchParams.set("editor", id);
    url.hash = id;
    window.history.replaceState(null, "", url);
  }

  return <div className={styles.setupEditor} id={activeId}>
    <div className={styles.setupToolbar}>
      <h2>Edit posting</h2>
      <label className={styles.sectionPicker}>Section to edit
        <NativeSelect value={activeId} onChange={event => selectSection(event.target.value)}>
          {groups.map(group => <optgroup key={group} label={group}>
            {sections.filter(section => section.group === group).map(section =>
              <option key={section.id} value={section.id}>{section.label}</option>)}
          </optgroup>)}
        </NativeSelect>
      </label>
    </div>
    {/* Keep visited forms mounted so switching sections preserves edits until they are saved. */}
    {sections.filter(section => visited.includes(section.id)).map(section =>
      <section key={section.id} aria-label={section.label} hidden={section.id !== activeId} className={styles.setupPanel}>
        {section.content}
      </section>)}
  </div>;
}
