import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { adminHistory } from "@server/services/nicejobs/admin-history";
import { ChoiceField } from "@client/components/ui/choice-field";
import { DirectoryEmpty, DirectoryTable } from "./admin-directory-results";
import { formatUserTime } from "@client/lib/timezone";
import layout from "@client/app/app/nicejobs/enrollments.module.css";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { HistoryFilters, historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { StatementDownload } from "./statement-download";

export async function AdminAuditHistory({ userId, base, query, realm }: { userId: string; base: string; query: HistoryQuery; realm?: string }) {
  const input = historyInput(query, ["result"]), data = await adminHistory.audit(userId, input);
  const admin = realm === "jobs";
  return <section className={admin ? layout.page + " nj-admin-directory" : "nj-workspace nj-admin-directory"}><header className="nj-admin-titlebar"><h1>{admin ? "Audit history" : "NiceJobs audit history"}</h1>
    {data.records.length > 0 && <StatementDownload filename="nicejobs-audit-page.csv" label="Export this page (CSV)" rows={[
      ["Event ID", "Time (UTC)", "Action", "Result", "Organization", "Record type", "Record ID", "Acting user ID"],
      ...data.records.map(row => [row.id, row.createdAt.toISOString(), row.action, row.result, row.organization?.name ?? "", row.entityType, row.entityId ?? "", row.actorUserId ?? ""]),
    ]}/>}
    </header>
    <AdminDirectoryFilters title="Find audit events" active={Boolean(input.search || input.result || (admin && input.divisionId))}>
    <HistoryFilters base={base} view="admin-audit" input={input} companyId={data.companyId} divisions={data.divisions} searchLabel="Action, record type, record ID or user ID">
      <ChoiceField name="result" label="Result" defaultValue={String(input.result ?? "")}
        options={[{ value: "", label: "All results" }, { value: "SUCCESS", label: "Success" }, { value: "FAILURE", label: "Failure" }, { value: "DENIED", label: "Denied" }]}/>
    </HistoryFilters></AdminDirectoryFilters>
    {data.records.length ? <DirectoryTable realm={realm} legacyRegion="Audit event results" className="business-table" label="NiceJobs audit events"
      columns={["When (UTC)", "Action", "Result", "Organization", "Record", "Acting user"]}
      rows={data.records.map(row => ({ key: row.id,
        sortValues: [row.createdAt.toISOString(), row.action, row.result, row.organization?.name ?? "Unavailable", [row.entityType, row.entityId].filter(Boolean).join(" "), row.actorUserId ?? "No user recorded"],
        cells: [
        admin ? <time dateTime={row.createdAt.toISOString()} title={row.createdAt.toISOString()}>{formatUserTime(row.createdAt, "UTC")}</time> : row.createdAt.toISOString().replace("T", " ").replace("Z", ""), row.action, <span className="nj-admin-result" data-result={row.result}>{admin ? row.result.charAt(0) + row.result.slice(1).toLowerCase() : row.result}</span>, row.organization?.name ?? "Unavailable",
        <>{row.entityType}{row.entityId && <p><code>{row.entityId}</code></p>}</>, row.actorUserId ?? "No user recorded",
      ] }))}/> : admin ? <DirectoryEmpty>{input.cursor ? "No older events on this page." : input.search || input.result || input.divisionId ? "No audit events match these filters." : "No audit events have been recorded in this workspace."}</DirectoryEmpty> : <Feedback>No audit events match these filters.</Feedback>}
    {admin ? (data.nextCursor || input.cursor) && <nav className={layout.pager} aria-label="Audit history pages">
      {input.cursor && <Link href={historyHref(base, "admin-audit", input)}>Latest events</Link>}
      {data.nextCursor && <Link href={historyHref(base, "admin-audit", input, data.nextCursor)}>Older audit events</Link>}
    </nav> : data.nextCursor && <Link href={historyHref(base, "admin-audit", input, data.nextCursor)}>Older audit events</Link>}
  </section>;
}
