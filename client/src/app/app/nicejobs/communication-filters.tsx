"use client";

import { useId, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Anchor } from "@client/components/ui/navigation";
import styles from "./communications.module.css";

export function CommunicationFilters({ action, scope, search, priority, required, resetHref }: {
  action: string; scope: Record<string,string>; search: string; priority: string; required: boolean; resetHref: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(Boolean(priority || required));
  return <Form method="get" action={action} className={styles.filters} role="search" aria-label="Find messages">
    {Object.entries(scope).map(([name,value]) => <HiddenField key={name} name={name} value={value}/>)}
    <div className={styles.tools}>
      <TextField name="search" type="search" aria-label="Search messages" placeholder="Search messages" maxLength={200}
        defaultValue={search} startContent={<Search size={17} aria-hidden="true"/>}/>
      <Button type="button" variant="bordered" aria-expanded={open} aria-controls={id} onPress={() => setOpen(!open)}>
        <SlidersHorizontal size={16} aria-hidden="true"/>Filters
      </Button>
      <Button type="submit" variant="bordered">{open ? "Apply" : "Search"}</Button>
    </div>
    <div id={id} className={styles.filterOptions} hidden={!open}>
      <ChoiceField name="priority" label="Priority" defaultValue={priority} options={[
        { value: "", label: "Any priority" }, ...["Low", "Normal", "High", "Critical"].map(label => ({ value: label.toUpperCase(), label })),
      ]}/>
      <Checkbox name="required" value="true" defaultSelected={required}>Acknowledgement required</Checkbox>
    </div>
    {(search || priority || required) && <Anchor className={styles.reset} href={resetHref}>Clear filters</Anchor>}
  </Form>;
}
