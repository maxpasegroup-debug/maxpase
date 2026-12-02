// These labels are rendered on the server and again during hydration. ICU range
// punctuation and month abbreviations vary between Node and browser versions.
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

export function reportDate(isoDay: string, format: "full" | "short" | "long" | "month" = "full") {
  const [year, month, day] = isoDay.split("-").map(Number);
  if (format === "month") return months[month - 1] + " " + year;
  const monthName = format === "long" ? months[month - 1] : shortMonths[month - 1];
  const dayAndMonth = day + " " + monthName;
  return format === "short" ? dayAndMonth : dayAndMonth + " " + year;
}

export function trendRangeLabel(from: string, to: string) {
  if (from === to) return reportDate(to);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const start = sameMonth ? Number(from.slice(-2)) : reportDate(from, sameYear ? "short" : "full");
  return start + " – " + reportDate(to);
}
