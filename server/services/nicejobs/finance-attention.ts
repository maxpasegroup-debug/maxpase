import type { Prisma } from "@prisma/client";
import { workforceReadPermissions } from "@client/lib/nicejobs-control-navigation";
import { postedPayoutStatement } from "./approved-payouts";
import { opportunityAssignments } from "./executive-outcomes";
import { countFailedReconciliations } from "./failed-reconciliations";
import type { LaunchOpportunityCode } from "./in-house-opportunity";

const sourcePermissions = {
  incentives: ["nicejobs.finance.incentive.read"],
  adjustments: ["nicejobs.finance.wallet.adjust", "nicejobs.finance.wallet.read"],
  settlements: ["nicejobs.finance.settlement.read"],
  payouts: ["nicejobs.finance.payout.read"],
  exceptions: ["nicejobs.finance.reconcile"],
};
export type FinanceAttentionKind = keyof typeof sourcePermissions;
export function financeAttentionPermissions(kind: FinanceAttentionKind) {
  return ["nicejobs.command.read", ...workforceReadPermissions, ...sourcePermissions[kind]];
}

export const pendingEarningFilter = { status: { in: ["UNDER_REVIEW", "APPROVED"] } };
export const pendingAdjustmentFilter = { status: { in: ["UNDER_REVIEW", "APPROVED"] } };
export const pendingSettlementFilter = { status: { in: ["REVIEW", "APPROVAL_GRANTED"] } };
export const pendingPayoutFilter = { amountMinor: { gt: 0n }, receipt: null, statement: postedPayoutStatement } satisfies Prisma.NiceJobsPayoutIntentWhereInput;

export async function readFinanceAttention(db: Prisma.TransactionClient, companyId: string, productId: string,
  divisionsFor: (kind: FinanceAttentionKind) => string[], opportunity?: LaunchOpportunityCode) {
  async function count(kind: FinanceAttentionKind) {
    const divisionIds = divisionsFor(kind);
    if (!divisionIds.length) return null;
    const assignment = opportunityAssignments(companyId, productId, divisionIds, opportunity);
    const wallet = { assignment };
    switch (kind) {
      case "incentives": return db.niceJobsIncentiveEarning.count({ where: { ...pendingEarningFilter, assignment } });
      case "adjustments": return db.niceJobsWalletAdjustment.count({ where: { ...pendingAdjustmentFilter, wallet } });
      case "settlements": return db.niceJobsSettlementPeriod.count({ where: { ...pendingSettlementFilter,
        policy: { companyId, divisionId: assignment.divisionId, jobVersion: assignment.version } } });
      case "payouts": return db.niceJobsPayoutIntent.count({ where: { ...pendingPayoutFilter, statement: { ...pendingPayoutFilter.statement, wallet } } });
      case "exceptions": return countFailedReconciliations(db, { companyId, productId, divisionIds, opportunity });
    }
  }
  const [incentives, adjustments, settlements, payouts, exceptions] = await Promise.all([
    count("incentives"), count("adjustments"), count("settlements"), count("payouts"), count("exceptions"),
  ]);
  const counts = { incentives, adjustments, settlements, payouts, exceptions };
  return Object.values(counts).some(value => value !== null) ? counts : null;
}
