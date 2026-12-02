"use client";

import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow, type TableProps } from "@heroui/table";
import { useState, type ReactNode } from "react";
import styles from "@client/app/app/nicejobs/admin-management.module.css";

export type AdminRecordRow = { key: string; cells: ReactNode[]; sortValues: string[] };
type Sort = NonNullable<TableProps["sortDescriptor"]>;
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function AdminRecordsTable({ label, columns, rows, className }: {
  label: string; columns: string[]; rows: AdminRecordRow[]; className: string;
}) {
  const [sort, setSort] = useState<Sort>();
  // Cursor pagination is performed by the server. Sort just the records on this page.
  const index = sort ? columns.indexOf(String(sort.column)) : -1;
  const ordered = index < 0 ? rows : [...rows].sort((a, b) => {
    const order = collator.compare(a.sortValues[index], b.sortValues[index]);
    return sort?.direction === "descending" ? -order : order;
  });
  return <div className={styles.results}>
    <p className={styles.recordsCount}><span>{rows.length} {rows.length === 1 ? "record" : "records"} on this page</span>
      {rows.length > 1 && <span>Select a column to sort this page.</span>}
    </p>
    <div className={styles.tableViewport} role="region" aria-label={label + " results"} tabIndex={0}>
      <Table removeWrapper aria-label={label} sortDescriptor={sort} onSortChange={setSort}
        classNames={{ table: className, sortIcon: styles.sortIcon }}>
        <TableHeader>{columns.map(column =>
          <TableColumn key={column} allowsSorting={rows.length > 1}>{column}</TableColumn>
        )}</TableHeader>
        <TableBody>{ordered.map(row => <TableRow key={row.key}>
          {row.cells.map((cell, i) => <TableCell key={columns[i]} data-label={columns[i]}>{cell}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </div>
  </div>;
}
