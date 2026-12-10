import type { z } from "zod";
import type { trainingPlan } from "./onboarding-input";

type Plan = z.infer<typeof trainingPlan>;

export function orderedTrainingItems(p: Plan, phase: string) {
  return phase === "ORIENTATION"
    ? [...(p.orientation?.modules ?? [])].sort((a, b) => a.order - b.order).flatMap(m => [...m.lessons].sort((a, b) => a.order - b.order).map(l => ({ ...l, module: m.title, required: m.required && l.required })))
    : [...(p.ojt?.stages ?? [])].sort((a, b) => a.order - b.order).flatMap(s => [...s.activities].sort((a, b) => a.order - b.order).map(a => ({ ...a, module: s.title })));
}
