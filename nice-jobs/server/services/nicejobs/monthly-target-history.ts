import { isTimezone } from "@client/lib/timezone";
export type TargetCycle = { month:string; target:number };
const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/;

export function planTimezone(metadata: unknown, fallback: string) {
  let value = metadata;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  const saved = value && typeof value === "object" && "niceJobsPlanTimezone" in value ? value.niceJobsPlanTimezone : null;
  return typeof saved === "string" && isTimezone(saved) ? saved : isTimezone(fallback) ? fallback : "UTC";
}

export function readTargetCycles(raw: unknown): TargetCycle[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((row):row is TargetCycle => row && typeof row.month==="string" && validMonth.test(row.month)
    && Number.isSafeInteger(row.target) && row.target>0).sort((a,b)=>a.month.localeCompare(b.month));
}
export function targetForCycle(cycles: TargetCycle[], month:string) {
  return cycles.filter(c=>c.month<=month).at(-1)?.target ?? null;
}
export function planCalendarMonth(date:Date,timezone:string) {
  const parts=new Intl.DateTimeFormat("en",{timeZone:timezone,month:"2-digit",year:"numeric"}).formatToParts(date);
  return parts.find(p=>p.type==="year")!.value+"-"+parts.find(p=>p.type==="month")!.value;
}
export function followingCalendarMonth(month:string) {
  const next=new Date(month+"-01T12:00:00Z");next.setUTCMonth(next.getUTCMonth()+1);
  return next.toISOString().slice(0,7);
}

export function effectiveTarget(metadata: Record<string,unknown>,now:Date) {
  const history=readTargetCycles(metadata.niceJobsEarningTargetHistory);
  const timezone=typeof metadata.niceJobsPlanTimezone==="string" ? metadata.niceJobsPlanTimezone:"UTC";
  let current:number|null=null;
  if (history.length) {
    try {current=targetForCycle(history,planCalendarMonth(now,timezone));} catch { /* Older account without a valid planning calendar. */ }
  }
  return current ?? (typeof metadata.niceJobsMonthlyEarningTarget==="number" ? metadata.niceJobsMonthlyEarningTarget : null);
}
