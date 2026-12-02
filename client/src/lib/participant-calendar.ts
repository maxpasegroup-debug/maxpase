export type TimelineEntry = {
  id: string;
  at: string;
  title: string;
  href: string;
  kind: "Learning" | "Application" | "Admission" | "Assignment" | "Work" | "Due";
};

export function calendarDate(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}

export function participantCalendar(now: Date, timezone: string, entries: TimelineEntry[]) {
  const today = calendarDate(now, timezone);
  const end = Date.parse(today + "T12:00:00Z");
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: new Date(end - (29 - i) * 86400000).toISOString().slice(0, 10),
    entries: [] as TimelineEntry[],
  }));
  const byDate = new Map(days.map((d) => [d.day, d.entries]));
  for (const entry of entries) byDate.get(calendarDate(new Date(entry.at), timezone))?.push(entry);
  return days;
}
