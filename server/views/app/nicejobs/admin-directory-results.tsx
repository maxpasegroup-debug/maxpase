import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { AdminRecordsTable, type AdminRecordRow } from "@client/components/ui/admin-records-table";
import styles from "@client/app/app/nicejobs/admin-management.module.css";
import { RecordsTable } from "@client/components/ui/records-table";

export function DirectoryTable({ realm, legacyRegion, showSortMenu, ...table }: {
  realm?: string; legacyRegion?: string; showSortMenu?: boolean; label: string; className: string; columns: string[]; rows: AdminRecordRow[];
}) {
  if (realm === "jobs") return <AdminRecordsTable {...table} showSortMenu={showSortMenu}/>;
  const records = <RecordsTable {...table} rows={table.rows.map(({ key, cells }) => ({ key, cells }))}/>;
  return legacyRegion
    ? <div className="nj-table-scroll" tabIndex={0} role="region" aria-label={legacyRegion}>{records}</div>
    : records;
}

export function DirectoryEmpty({ children }: { children: ReactNode }) {
  return <div className={styles.empty} role="status">
    <span className={styles.emptyIcon}><Inbox size={20} aria-hidden="true"/></span>
    <p>{children}</p>
  </div>;
}
