const indiaMonth = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" });
export function defaultDemoMonth(date = new Date()) {
  const parts = indiaMonth.formatToParts(date);
  return parts.find(part => part.type === "year")!.value + "-" + parts.find(part => part.type === "month")!.value;
}
