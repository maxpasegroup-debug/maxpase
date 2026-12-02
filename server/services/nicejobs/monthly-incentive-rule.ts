import { isTimezone } from "@client/lib/timezone";
import { z } from "zod";
import { NiceJobsError } from "./input";
import { boundedMoney, minorInput } from "./money";

const timeZone = z.string().refine(isTimezone, "Choose a valid accounting timezone");

export const cumulativeAdmissionRule = z.object({
  type: z.literal("MONTHLY_CUMULATIVE"),
  timezone: timeZone,
  // Empty scope means only the publishing job. Pooling requires the exact same
  // approved list, calendar and table on every independently governed job.
  sharedJobVersionIds: z.array(z.string().min(1).max(100)).max(20).default([])
    .refine(ids => new Set(ids).size === ids.length && ids.length !== 1, "Shared scope requires distinct job versions"),
  totalsMinor: z.array(minorInput).min(1).max(100)
    .refine(rows => rows.every((v,i) => Number(v) > (i ? Number(rows[i-1]) : 0)), "Cumulative totals must increase"),
}).strict();
export type CumulativeAdmissionRule = z.infer<typeof cumulativeAdmissionRule>;

export function cumulativeEntitlement(rule: CumulativeAdmissionRule, count: number, recognizedMinor = 0n) {
  if (!Number.isSafeInteger(count) || count < 0) throw new NiceJobsError("Invalid admission count");
  const covered = Math.min(count, rule.totalsMinor.length);
  const totalMinor = covered ? BigInt(rule.totalsMinor[covered - 1]) : 0n;
  return { count, covered, uncovered: count-covered, totalMinor, differenceMinor: boundedMoney(totalMinor-recognizedMinor) };
}

