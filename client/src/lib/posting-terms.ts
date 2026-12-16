export const durationUnits = ["days", "weeks", "months"] as const;
export type ProgrammeDuration = { amount: number; unit: typeof durationUnits[number] };

export function formatProgrammeDuration({ amount, unit }: ProgrammeDuration) {
  return amount + " " + (amount === 1 ? unit.slice(0, -1) : unit);
}

export type JobBonus = { amountINR: string; condition: string };

export function validJobBonusAmount(value: string) {
  return /^(0|[1-9]\d{0,10})(\.\d{1,2})?$/.test(value) && Number(value) > 0 && Number(value) <= 90_000_000_000;
}

export function formatJobBonus({ amountINR, condition }: JobBonus) {
  const value = Number(amountINR);
  const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);
  return condition ? amount + " · " + condition : amount;
}
