"use client";
import { Button } from "@client/components/ui/primitives";
import { reportCsv } from "@client/lib/report-csv";

export function StatementDownload({ filename, rows, label = "Download statement (CSV)" }: {
  filename: string; rows: (string | number)[][]; label?: string;
}) {
  function download() {
    const url = URL.createObjectURL(new Blob(["\uFEFF", reportCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Button size="sm" variant="bordered" onPress={download}>{label}</Button>;
}
