"use client";

import { Table, TableHeader, TableColumn, TableBody, TableRow, TableCell } from "@heroui/table";
import type { ReactNode } from "react";

export function RecordsTable({ columns, rows, className, label }: {
  label: string; className: string; columns: string[]; rows: { key: string; cells: ReactNode[] }[];
}) {
  return <Table removeWrapper aria-label={label} classNames={{ table: className }}>
    <TableHeader>{columns.map(column => <TableColumn key={column}>{column}</TableColumn>)}</TableHeader>
    <TableBody>{rows.map(row => <TableRow key={row.key}>
      {row.cells.map((cell, index) => <TableCell key={columns[index]} data-label={columns[index]}>{cell}</TableCell>)}
    </TableRow>)}</TableBody>
  </Table>;
}
