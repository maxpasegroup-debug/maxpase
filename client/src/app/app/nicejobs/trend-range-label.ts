export const dates = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export function trendRangeLabel(from: string, to: string) {
  return dates.formatRange(new Date(from), new Date(to));
}
