import { z } from "zod";

export type DashboardDates = { from?: unknown; to?: unknown };
const day = 86_400_000;
const dates = z.object({ from: z.iso.date(), to: z.iso.date() });
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function dashboardPeriod(input: DashboardDates, asOf: Date) {
  const today = isoDay(asOf);
  const monthStart = today.slice(0, 7) + "-01";
  let from = monthStart, to = today, error: string | null = null;
  if (input.from !== undefined || input.to !== undefined) {
    const parsed = dates.safeParse(input);
    if (!parsed.success) error = "Enter a valid start date and end date.";
    else if (parsed.data.from > parsed.data.to) error = "Choose an end date on or after the start date.";
    else if (parsed.data.to > today) error = "Choose an end date on or before today (UTC).";
    else ({ from, to } = parsed.data);
  }
  const start = new Date(from), end = new Date(new Date(to).getTime() + day);
  const days = (end.getTime() - start.getTime()) / day;
  const last = new Date(to);
  const months = (last.getUTCFullYear() - start.getUTCFullYear()) * 12 + last.getUTCMonth() - start.getUTCMonth() + 1;
  const interval = days <= 31 ? "Daily" : days <= 120 ? "Weekly" : months <= 36 ? "Monthly" : "Yearly";
  const yearStep = Math.ceil((last.getUTCFullYear() - start.getUTCFullYear() + 1) / 36);
  const buckets: { from: string; to: string }[] = [];
  const cursor = new Date(start);
  while (cursor < end) {
    const first = isoDay(cursor);
    if (interval === "Monthly") cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
    else if (interval === "Yearly") cursor.setUTCFullYear(cursor.getUTCFullYear() + yearStep, 0, 1);
    else cursor.setUTCDate(cursor.getUTCDate() + (interval === "Weekly" ? 7 : 1));
    buckets.push({ from: first, to: isoDay(new Date(Math.min(cursor.getTime(), end.getTime()) - day)) });
  }
  return { from, to, monthStart, endExclusive: isoDay(end), isMonthToDate: from === monthStart && to === today,
    interval: interval === "Yearly" && yearStep > 1 ? `${yearStep}-year` : interval, buckets, error };
}
