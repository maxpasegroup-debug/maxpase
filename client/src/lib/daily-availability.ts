export function hoursFromMinutes(minutes: string | number | null | undefined): string {
  if (minutes == null || String(minutes).trim() === "" || !Number.isFinite(Number(minutes))) return "";
  // Two decimal places distinguish every whole minute in a saved application.
  return String(Number((Number(minutes) / 60).toFixed(2)));
}

export function minutesFromHours(hours: string): string {
  return hours.trim() && Number.isFinite(Number(hours)) ? String(Math.round(Number(hours) * 60)) : "";
}

export function durationInHours(minutes: string | number | null | undefined): string {
  const hours = hoursFromMinutes(minutes);
  return hours ? `${hours} ${hours === "1" ? "hour" : "hours"}` : "";
}

export function dailyAvailabilityLabel(minutes: string | number | null | undefined): string {
  const duration = durationInHours(minutes);
  return duration ? duration + " per day" : "—";
}

export const dailyHoursInput = {
  type: "number", inputMode: "decimal", min: Number(hoursFromMinutes(5)), max: 12, step: 0.01,
  placeholder: "e.g. 1.5"
} as const;
