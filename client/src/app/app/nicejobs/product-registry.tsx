"use client";

import { useActionState, useState, type ReactNode } from "react";
import { ArrowUpRight, BookOpen, BriefcaseBusiness, Building2, Layers3, LockKeyhole, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { saveVacancyCount } from "@server/view-actions/ssr-function";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import type { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import styles from "./product-registry.module.css";

type RegistryData = Awaited<ReturnType<typeof niceJobsControlPanel.productRegistry>>;
type Group = "All" | "Products" | "Programmes";
type RecordView = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  editor?: ReactNode;
  facts: { label: string; value: string }[];
};

function displayLabel(value: string) {
  if (value === "PROGRAM") return "Programme";
  if (value !== value.toUpperCase()) return value;
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

function matches(record: RecordView, term: string) {
  return [record.name, record.description, displayLabel(record.status), ...record.facts.map(fact => fact.value)]
    .some(value => value?.toLowerCase().includes(term));
}

type Programme = NonNullable<RegistryData["programmes"]>[number];

function VacancyEditor({ programme, realm }: { programme: Programme; realm: string }) {
  const router = useRouter();
  const saved = String(programme.vacancyCount ?? "");
  const [draft, setDraft] = useState<{ value: string; expected: string } | null>(null);
  const [state, action, pending] = useActionState(async (previous: { message?: string; error?: string }, form: FormData) => {
    const result = await saveVacancyCount(previous, form);
    if (result.message) {
      setDraft(null);
      router.refresh();
    }
    return result;
  }, {});
  return <Form action={action} className={styles.vacancyForm}>
    <HiddenField name="programmeId" value={programme.id}/><HiddenField name="divisionId" value={programme.organizationId}/>
    <HiddenField name="realm" value={realm}/><HiddenField name="expected" value={draft?.expected ?? saved}/>
    <TextField label="Public vacancies" aria-label={"Public vacancies for " + programme.name} name="count" inputMode="numeric" pattern="[0-9]*"
      value={draft?.value ?? saved} isReadOnly={pending} onValueChange={value => setDraft({ value, expected: draft?.expected ?? saved })} description="Active programmes appear on the website. Leave blank to hide the listing."/>
    <SubmitButton color="primary" pending={pending} isDisabled={!draft || draft.value === saved}>Save count</SubmitButton>
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    {state.message && <Feedback tone="success">{state.message}</Feedback>}
  </Form>;
}

function CatalogueSection({ group, records, term }: {
  group: "Products" | "Programmes"; records: RecordView[] | null; term: string;
}) {
  const products = group === "Products";
  const Icon = products ? Layers3 : BookOpen;
  const title = products ? "Products & services" : "Programmes";
  const visible = term ? records?.filter(record => matches(record, term)) : records;
  const titleId = products ? "catalogue-products" : "catalogue-programmes";

  return <section className={styles.panel} aria-labelledby={titleId} data-group={group}>
    <header className={styles.panelHeading}>
      <span className={styles.icon}><Icon size={21} aria-hidden="true"/></span>
      <h2 id={titleId}>{title}</h2>
      {visible && <span className={styles.count} aria-live="polite" aria-atomic="true">
        {visible.length}<span className="sr-only"> {visible.length === 1 ? "record" : "records"} shown</span>
      </span>}
    </header>
    {visible?.length ? <ul className={styles.records}>{visible.map(record =>
      <li key={record.id}>
        <div className={styles.recordHeading}>
          <h3>{record.name}</h3>
          <span className={styles.state} data-value={record.status.toUpperCase()}>
            <span className="sr-only">{products ? "Lifecycle" : "Status"} </span>{displayLabel(record.status)}
          </span>
        </div>
        {record.description && <p className={styles.description}>{record.description}</p>}
        <dl className={styles.facts}>
          {record.facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
        {record.editor}
      </li>
    )}</ul> : <div className={styles.empty}>
      {records === null ? <><LockKeyhole size={18} aria-hidden="true"/>Programme read access is required to view these records.</>
        : term && records.length ? <>No {group.toLowerCase()} match your search.</>
        : <>No {group.toLowerCase()} are available in this scope.</>}
    </div>}
  </section>;
}

export function ProductRegistry({ data, company, division, companiesHref, postingsHref, realm = "jobs" }: {
  data: RegistryData; realm?: string; company: string; division?: string; companiesHref?: string; postingsHref?: string;
}) {
  const [group, setGroup] = useState<Group>("All");
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const products = data.products.map(product => ({
    id: product.id, name: product.name, description: product.description, status: product.lifecycle,
    facts: [
      { label: "Product type", value: displayLabel(product.type) },
      { label: "Division", value: product.division?.name ?? "Unassigned" },
    ],
  }));
  const programmes = data.programmes?.map(programme => {
    const facts = [{ label: "Division", value: programme.division.name }];
    if (programme.kind !== "PROGRAM") facts.push({ label: "Programme type", value: displayLabel(programme.kind) });
    if (programme.productName) facts.push({ label: "Linked product", value: programme.productName });
    if (programme.durationDays !== null) facts.push({ label: "Duration", value: programme.durationDays + (programme.durationDays === 1 ? " day" : " days") });
    if (programme.capacity !== null) facts.push({ label: "Capacity", value: programme.capacity + (programme.capacity === 1 ? " place" : " places") });
    facts.push({ label: "Vacancy count", value: programme.vacancyCount === null ? "Not set" : String(programme.vacancyCount) });
    return { editor: programme.canEditVacancy ? <VacancyEditor key={programme.id} programme={programme} realm={realm}/> : undefined, id: programme.id, name: programme.name, description: programme.description, status: programme.status, facts };
  }) ?? null;

  return <section className={styles.page} aria-labelledby="catalogue-title">
    <header className={styles.pageHeading}>
      <div>
        <h1 id="catalogue-title">Products &amp; Programmes</h1>
        <p className={styles.scope}><Building2 size={15} aria-hidden="true"/>{company}{division && <> · {division}</>}</p>
      </div>
      {realm !== "jobs" && (companiesHref || postingsHref) && <nav className={styles.actions} aria-label="Related workspaces">
        {companiesHref && <Anchor className={styles.secondary} href={companiesHref}>Companies &amp; brands <ArrowUpRight size={15} aria-hidden="true"/></Anchor>}
        {postingsHref && <Anchor className={styles.primary} href={postingsHref}><BriefcaseBusiness size={16} aria-hidden="true"/>Job postings</Anchor>}
      </nav>}
    </header>
    <div className={styles.toolbar}>
      <div className={styles.switcher} role="group" aria-label="Catalogue sections">
        {(["All", "Products", "Programmes"] as const).map(name =>
          <Button type="button" key={name} variant="light" aria-pressed={group === name} onPress={() => setGroup(name)}>{name}</Button>
        )}
      </div>
      <TextField type="search" aria-label="Search catalogue" placeholder="Search catalogue" value={search}
        onValueChange={setSearch} isClearable onClear={() => setSearch("")} className={styles.search}
        startContent={<Search size={17} aria-hidden="true"/>}/>
    </div>
    <div className={styles.sections} data-single={group !== "All"}>
      {group !== "Programmes" && <CatalogueSection group="Products" records={products} term={term}/>}
      {group !== "Products" && <CatalogueSection group="Programmes" records={programmes} term={term}/>}
    </div>
  </section>;
}
