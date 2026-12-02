import { z } from "zod";

export const pbaProposal = z.object({
  feeINR: z.number().int().min(0).max(10000000),
  incentiveINR: z.number().int().min(0).max(10000000),
  admissions: z.number().int().min(1).max(1000000),
  advisors: z.number().int().min(1).max(1000000),
  eligibility: z.string().trim().min(1).max(1000),
  engagement: z.string().trim().min(1).max(1000)
}).strict();

// Editable planning assumptions for the Director. Public disclosures read approved commercial records.
export const pbaStartingProposal: z.infer<typeof pbaProposal> = {
  feeINR: 10000, incentiveINR: 1000, admissions: 25, advisors: 5,
  eligibility: "Open to first-time advisors who complete the introduction, accept the policies and demonstrate accurate programme guidance during assessed practice.",
  engagement: "Proposed performance-based advisory work. Confirm the legal classification before issuing an offer. Review independently attributed enrollment and net fee evidence before approving an incentive."
};
