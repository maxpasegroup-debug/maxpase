import type { Prisma } from "@prisma/client";
import type { OpportunityConfiguration } from "./opportunity-configuration";
import { qualifyingAdmissions } from "./qualifying-admissions";

export type LevelRule = NonNullable<NonNullable<OpportunityConfiguration["journey"]>["prerequisite"]>;
export type LevelEligibility = { ready: boolean; verified: number; eligible: boolean };

export function evaluateLevelRule(rule: LevelRule, ready: boolean, verified: number): LevelEligibility {
  return { ready, verified, eligible: (!rule.requireReadiness || ready) && verified >= rule.verifiedAdmissions };
}

export async function readLevelEligibility(db: Prisma.TransactionClient, scope: { companyId: string; productId: string; personId: string }, rule: LevelRule) {
  const { companyId, productId, personId } = scope;
  const template = { companyId, productId, code: rule.sourceCode };
  const [training, verified] = await Promise.all([
    db.niceJobsOnboarding.findFirst({
      where: { status: "READY", readinessStatus: "READY", completedAt: { not: null },
        application: { candidateId: personId, companyId, area: { version: { template } } } },
      select: { id: true }
    }),
    qualifyingAdmissions(db, { companyId, referral: { version: { template }, assignment: { profile: { personId, companyId } } } })
  ]);
  return evaluateLevelRule(rule, !!training, verified);
}
