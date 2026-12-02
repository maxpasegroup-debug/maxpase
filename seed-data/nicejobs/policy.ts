// Demo amounts use whole rupees. Live policies use explicit versioned minor-unit totals.
export type DemoOpportunityId = "aira" | "nidus";
export type DemoIncentivePolicy = {
  id: string;
  name: string;
  currency: "INR";
  timezone: "Asia/Kolkata";
  aggregation: "SHARED" | "PER_OPPORTUNITY";
  opportunityIds: readonly DemoOpportunityId[];
  maximumPublishedAdmissions: number;
  tiers: readonly { minimum: number; rate: number }[];
};
export const incentivePolicy: DemoIncentivePolicy = {
  id: "demo-shared-incentive-v1", name: "Shared monthly demo incentive", currency: "INR",
  timezone: "Asia/Kolkata", aggregation: "SHARED", opportunityIds: ["aira", "nidus"], maximumPublishedAdmissions: 10,
  tiers: [{ minimum: 1, rate: 8000 }, { minimum: 4, rate: 9000 }, { minimum: 5, rate: 10000 }]
};

export function incentiveTotal(count: number, policy = incentivePolicy) {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("Invalid admission count.");
  const recognized = Math.min(count, policy.maximumPublishedAdmissions);
  const rate = policy.tiers.filter(tier => tier.minimum <= recognized).sort((a, b) => b.minimum - a.minimum)[0]?.rate ?? 0;
  const total = rate * recognized;
  if (!Number.isSafeInteger(total)) throw new RangeError("Incentive exceeds the supported range.");
  return total;
}

export function incentiveTable(policy = incentivePolicy) {
  return Array.from({ length: policy.maximumPublishedAdmissions }, (_, i) => ({
    admissions: i + 1, total: incentiveTotal(i + 1, policy), increment: incentiveTotal(i + 1, policy) - incentiveTotal(i, policy)
  }));
}
