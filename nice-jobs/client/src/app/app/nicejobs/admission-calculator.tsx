"use client";
import { useState } from "react";
import { TextField } from "@client/components/ui/form-fields";

export function AdmissionCalculator({ totals }: { totals: readonly string[] }) {
  const [input, setInput] = useState("1");
  const count = /^\d+$/.test(input) ? Number(input) : NaN;
  const valid = Number.isSafeInteger(count) && count >= 0;
  return <div className="grid max-w-sm gap-2 py-3">
    <TextField type="number" min={0} step={1} label="Projected verified admissions" value={input}
      onChange={event => setInput(event.target.value)} isInvalid={input.length > 0 && !valid}/>
    <p aria-live="polite">{!valid ? "Enter a whole admission count." : count >= totals.length
      ? "The published table covers up to " + (totals.length - 1) + " admissions. An additional published rule is needed for this estimate."
      : "Estimated cumulative incentive · " + totals[count]}</p>
  </div>;
}
