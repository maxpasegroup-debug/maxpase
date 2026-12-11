import type { ReactNode } from "react";
import styles from "./analytics.module.css";

export function ReportTable({ label, columns, rows }: {
  label: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
}) {
  return <div className={styles.scroll}>
    <table className={styles.reportTable} aria-label={label} role="table">
      <thead role="rowgroup"><tr role="row">{columns.map(column =>
        <th key={column} scope="col" role="columnheader">{column}</th>
      )}</tr></thead>
      <tbody role="rowgroup">{rows.map(({ key, cells }) => <tr key={key} role="row">
        <th scope="row" role="rowheader">{cells[0]}</th>
        {cells.slice(1).map((value, index) => <td key={columns[index + 1]} role="cell">
          <span className={styles.cellLabel} aria-hidden="true">{columns[index + 1]}</span>
          <span>{value}</span>
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
