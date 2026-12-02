import { Button } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Link } from "@client/components/ui/navigation";
import type { ReactNode } from "react";

export type HistoryQuery = Record<string, string | string[] | undefined>;
export function historyInput(query: HistoryQuery, keys: string[]) {
  return Object.fromEntries(["companyId", "divisionId", "search", "cursor", ...keys].flatMap(key =>
    query[key] !== undefined && query[key] !== "" ? [[key, query[key]]] : []));
}
export function historyHref(base: string, view: string, input: HistoryQuery, cursor?: string) {
  const params = new URLSearchParams({ view });
  for (const [key, value] of Object.entries(input)) {
    if (key !== "cursor" && typeof value === "string" && value) params.set(key, value);
  }
  if (cursor) params.set("cursor", cursor);
  return base + "?" + params;
}
export function HistoryFilters({ base, view, input, companyId, divisions, searchLabel, children }: {
  base: string; view: string; input: HistoryQuery; companyId: string; divisions: { id: string; name: string }[];
  searchLabel: string; children: ReactNode;
}) {
  return <Form method="get" action={base} className="nj-filters" aria-label="Filter history">
    <HiddenField name="view" value={view}/><HiddenField name="companyId" value={companyId}/>
    <ChoiceField name="divisionId" label="Division" defaultValue={String(input.divisionId ?? "")}
      options={[{ value: "", label: "All authorized" }, ...divisions.map(d => ({ value: d.id, label: d.name }))]}/>
    <TextField name="search" label={searchLabel} defaultValue={String(input.search ?? "")} maxLength={200}/>
    {children}
    <Button type="submit" color="primary">Apply filters</Button>
    <Link href={historyHref(base, view, { companyId, divisionId: input.divisionId })}>Clear filters</Link>
  </Form>;
}
