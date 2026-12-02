/** Escape CSV cells and prevent spreadsheet applications from evaluating text as a formula. */
export function reportCsv(rows: (string | number)[][]) {
  function cell(value: string | number) {
    const text = String(value);
    const untrusted = typeof value === "string" && /^\s*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text);
    return '"' + (untrusted ? "'" + text : text).replaceAll('"', '""') + '"';
  }
  return rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
