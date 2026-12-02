import { Button } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Link } from "@client/components/ui/navigation";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";
import { historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { DirectoryEmpty } from "./admin-directory-results";

export async function AdminRecordSearch({ userId, base, query, realm }: { userId: string; base: string; query: HistoryQuery; realm?: string }) {
  const input = historyInput(query, []);
  delete input.cursor;
  const rows = await adminWorkspaceTools.search(userId, input);
  const searched = typeof input.search === "string" && input.search.trim();
  return <section className="nj-workspace nj-admin-directory"><h1>Search records</h1>
    <Form method="get" action={base} className="nj-filters"><HiddenField name="view" value="admin-search"/>
      {["companyId", "divisionId"].map(k => typeof input[k] === "string" && <HiddenField key={k} name={k} value={input[k]}/>)}
      <TextField name="search" label="Worker, opportunity title, enquiry or admission reference" maxLength={200} defaultValue={String(input.search ?? "")}/>
      <Button type="submit" color="primary">Search</Button>
    </Form>
    {searched && (rows.length ? <><p>Up to ten matches per record type.</p><ul className="nj-admin-rows">{rows.map(row => <li key={row.kind + row.id}>
      <Link href={historyHref(base, row.link.view, { companyId: input.companyId, ...row.link })}>{row.title}</Link> · {row.kind}<p>{row.description}</p>
    </li>)}</ul></> : realm === "jobs" ? <DirectoryEmpty>No matching records in this scope. Try another name, title or reference.</DirectoryEmpty> : <p>No matching records in this scope.</p>)}
  </section>;
}
