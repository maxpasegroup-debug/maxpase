"use client";

import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow, type TableProps } from "@heroui/table";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, SlidersHorizontal } from "lucide-react";
import { ChoiceField } from "./choice-field";
import { Button } from "./primitives";
import { useId, useState, type ReactNode } from "react";
import styles from "@client/app/app/nicejobs/admin-management.module.css";

export type AdminRecordRow = { key: string; cells: ReactNode[]; sortValues: string[] };
type Sort = NonNullable<TableProps["sortDescriptor"]>;
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function AdminDirectoryFilters({ title, active, children }: { title: string; active: boolean; children: ReactNode }) {
  const id = useId();
  const [expanded, setExpanded] = useState(active);
  return <>
    <div className={styles.filterHeading}><h2>{title}</h2>
      <Button type="button" size="sm" variant="bordered" aria-controls={id} aria-expanded={expanded}
        onPress={() => setExpanded(!expanded)}><SlidersHorizontal size={15} aria-hidden="true"/>{active ? "Filters applied" : "Filters"}</Button>
    </div>
    <div id={id} className={styles.filterBody} data-expanded={expanded}>{children}</div>
  </>;
}

export function AdminRecordsTable({ label, columns, rows, className, showSortMenu = false }: {
  label: string; columns: string[]; rows: AdminRecordRow[]; className: string; showSortMenu?: boolean;
}) {
  const [sort, setSort] = useState<Sort>();
  const sortOptions = columns.map(label => ({ label, value: label }));
  if (showSortMenu) sortOptions.unshift({ label: "Default order", value: "" });
  // Cursor pagination is performed by the server. Sort just the records on this page.
  const index = sort ? columns.indexOf(String(sort.column)) : -1;
  const ordered = index < 0 ? rows : [...rows].sort((a, b) => {
    const order = collator.compare(a.sortValues[index], b.sortValues[index]);
    return sort?.direction === "descending" ? -order : order;
  });
  return <div className={styles.results}>
    <div className={styles.recordsCount}><span>{rows.length} {rows.length === 1 ? "record" : "records"} on this page</span>
      {rows.length > 1 && !showSortMenu && <span className={styles.desktopSort}>Select a column to sort this page.</span>}
      {rows.length > 1 && <div className={showSortMenu ? styles.sortMenu : styles.mobileSort}>
        <ChoiceField label={showSortMenu ? "Sort this page by" : undefined} aria-label={showSortMenu ? undefined : "Sort records by"}
          placeholder={showSortMenu ? "Default order" : "Sort by"}
          options={sortOptions}
          value={sort ? String(sort.column) : ""} onValueChange={column => setSort(column ? { column, direction: "ascending" } : undefined)}/>
        {sort && <Button isIconOnly type="button" variant="bordered" aria-label={sort.direction === "ascending" ? "Sort descending" : "Sort ascending"}
          onPress={() => setSort({ ...sort, direction: sort.direction === "ascending" ? "descending" : "ascending" })}>
          {sort.direction === "ascending" ? <ArrowUpNarrowWide size={17}/> : <ArrowDownWideNarrow size={17}/>}
        </Button>}
      </div>}
    </div>
    <div className={styles.tableViewport} role="region" aria-label={label + " results"} tabIndex={0}>
      <Table removeWrapper aria-label={label} sortDescriptor={sort} onSortChange={setSort}
        classNames={{ table: className, sortIcon: styles.sortIcon }}>
        <TableHeader>{columns.map(column =>
          <TableColumn key={column} allowsSorting={rows.length > 1}>{column}</TableColumn>
        )}</TableHeader>
        <TableBody>{ordered.map(row => <TableRow key={row.key}>
          {row.cells.map((cell, i) => <TableCell key={columns[i]} data-label={columns[i]}><span className={styles.cellLabel}>{columns[i]}</span><div className={styles.cellValue}>{cell}</div></TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </div>
  </div>;
}
