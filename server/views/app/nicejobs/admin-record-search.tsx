import { ArrowUpRight, Search } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Link } from "@client/components/ui/navigation";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";
import { historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { DirectoryEmpty } from "./admin-directory-results";
import styles from "@client/app/app/nicejobs/admin-management.module.css";
import layout from "@client/app/app/nicejobs/enrollments.module.css";

const titles: Record<string, string> = { Workforce: "Workforce assignments", Enquiry: "Enquiries" };

export async function AdminRecordSearch({ userId, base, query, realm }: { userId: string; base: string; query: HistoryQuery; realm?: string }) {
  const input = historyInput(query, []);
  delete input.cursor;
  const rows = await adminWorkspaceTools.search(userId, input);
  const searched = typeof input.search === "string" && input.search.trim();
  const types = Array.from(new Set(rows.map(row => row.kind)));
  const scope = { companyId: input.companyId, divisionId: input.divisionId };
  const admin = realm === "jobs";
  return <section className={admin ? layout.page : "nj-workspace nj-admin-directory"}>
    {admin ? <header className={layout.heading}><h1>Search records</h1></header> : <h1>Search records</h1>}
    <Form method="get" action={base} className={admin ? styles.recordSearch : "nj-filters"} role={admin ? "search" : undefined} aria-label={admin ? "Search records" : undefined}><HiddenField name="view" value="admin-search"/>
      {["companyId", "divisionId"].map(k => typeof input[k] === "string" && <HiddenField key={k} name={k} value={input[k]}/>)}
      <TextField key={String(input.search ?? "")} type="search" name="search" label="Worker, opportunity title or enquiry"
        placeholder="Enter a name, title or reference" startContent={<Search size={16} aria-hidden="true"/>} maxLength={200} defaultValue={String(input.search ?? "")}/>
      <Button type="submit" color="primary">Search</Button>{searched && <Link href={historyHref(base, "admin-search", scope)}>Clear search</Link>}
    </Form>
    {searched && (rows.length ? <><p>Showing up to ten matches per record type for “{searched}”.</p>
      {types.map(kind => <section key={kind} className={admin ? layout.panel + " " + styles.matchGroup : styles.matchGroup}><h2>{titles[kind] ?? kind}</h2><ul>
        {rows.filter(row => row.kind === kind).map(row => <li key={row.id}>
          <Link prefetch={false} href={historyHref(base, row.link.view, { ...scope, ...row.link })}>
            <span><strong>{row.title}</strong><small>{row.description}</small></span><ArrowUpRight size={15} aria-hidden="true"/>
          </Link></li>)}
      </ul></section>)}</> : realm === "jobs" ? <DirectoryEmpty>No matching records in this scope. Try another name, title or reference.</DirectoryEmpty> : <p>No matching records in this scope.</p>)}
  </section>;
}
