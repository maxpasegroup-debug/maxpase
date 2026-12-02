import { Prisma } from "@prisma/client";
import { workforceReadPermissions } from "@client/lib/nicejobs-control-navigation";

export const dashboardPayoutPermissions = ["nicejobs.command.read", "nicejobs.finance.payout.read", ...workforceReadPermissions] as const;

export const postedPayoutStatement = {
  status: "APPROVED", period: { status: { in: ["APPROVED", "CLOSED"] }, approvedAt: { not: null } },
  debit: { type: "SETTLEMENT", status: "POSTED" },
} satisfies Prisma.NiceJobsSettlementStatementWhereInput;

export function approvedPayoutsWhere(asOf: Date, assignment: Prisma.NiceJobsAssignmentWhereInput, policyVersionId?: string): Prisma.NiceJobsPayoutIntentWhereInput {
  // Payout requests consume a human-approved settlement. The receipt tracks the subsequent transfer.
  return { createdAt: { lte: asOf }, amountMinor: { gt: 0n }, statement: {
    ...postedPayoutStatement, period: { ...postedPayoutStatement.period, policyVersionId, approvedAt: { not: null, lte: asOf } },
    debit: { ...postedPayoutStatement.debit, createdAt: { lte: asOf } }, wallet: { assignment },
  } };
}

export async function payoutTotals(db: Prisma.TransactionClient, scope: { companyId: string; productId: string; opportunity?: string },
  divisions: string[], asOf: Date, receiptPeriod?: { gte: Date; lte: Date }) {
  const rows = await db.$queryRaw<{ currency: string; total: string; count: number }[]>`
    SELECT i.currency, sum(i."amountMinor")::text AS total, count(*)::int AS count
    FROM "NiceJobsPayoutIntent" i
    JOIN "NiceJobsSettlementStatement" s ON s.id = i."statementId" AND s.status = 'APPROVED'
    JOIN "NiceJobsSettlementPeriod" sp ON sp.id = s."periodId" AND sp.status IN ('APPROVED','CLOSED') AND sp."approvedAt" <= ${asOf}
    JOIN "NiceJobsWalletLedger" d ON d."statementId" = s.id AND d.status = 'POSTED' AND d.type = 'SETTLEMENT' AND d."createdAt" <= ${asOf}
    JOIN "NiceJobsWallet" w ON w.id = s."walletId" JOIN "NiceJobsAssignment" a ON a.id = w."assignmentId"
    JOIN "NiceJobsWorkerProfile" p ON p.id = a."profileId" AND p."companyId" = ${scope.companyId}
    JOIN "NiceJobsVersion" v ON v.id = a."versionId" JOIN "NiceJobsTemplate" t ON t.id = v."templateId"
      AND t."companyId" = ${scope.companyId} AND t."productId" = ${scope.productId}
    WHERE i."createdAt" <= ${asOf} AND i."amountMinor" > 0 AND a."divisionId" IN (${Prisma.join(divisions)})
      ${scope.opportunity ? Prisma.sql`AND t.code = ${scope.opportunity}` : Prisma.empty}
      ${receiptPeriod ? Prisma.sql`AND EXISTS (SELECT 1 FROM "NiceJobsPaymentReceipt" r WHERE r."intentId" = i.id
        AND r."verifiedAt" >= ${receiptPeriod.gte} AND r."verifiedAt" <= ${receiptPeriod.lte})` : Prisma.empty}
    GROUP BY i.currency ORDER BY i.currency`;
  return rows.map(row => ({ currency: row.currency, _count: { _all: row.count }, _sum: { amountMinor: BigInt(row.total) } }));
}
