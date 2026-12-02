import { Prisma } from "@prisma/client";
import { z } from "zod";
import { workforceReadPermissions } from "@client/lib/nicejobs-control-navigation";
import type { LaunchOpportunityCode } from "./in-house-opportunity";
import type { dashboardPeriod } from "./dashboard-period";

export const dashboardLiabilityPermissions = ["nicejobs.command.read", "nicejobs.finance.wallet.read", ...workforceReadPermissions] as const;

type Scope = { companyId: string; productId: string; divisionIds: string[]; opportunity?: LaunchOpportunityCode };
type WalletPage = { after?: string; limit: number; search?: string; status?: string; assignmentId?: string };
const minorUnits = z.string().regex(/^-?\d+$/);
const currencyTotals = z.array(z.object({ currency: z.string(), amountMinor: minorUnits }));
const walletAmounts = z.array(z.object({ walletId: z.string(), outstandingMinor: minorUnits }));

function wallets(scope: Scope, page?: WalletPage) {
  return Prisma.sql`SELECT w.id, w.currency FROM "NiceJobsWallet" w
    JOIN "NiceJobsAssignment" a ON a.id = w."assignmentId"
    JOIN "NiceJobsWorkerProfile" p ON p.id = a."profileId" AND p."companyId" = ${scope.companyId}
    JOIN "NiceJobsVersion" v ON v.id = a."versionId"
    JOIN "NiceJobsTemplate" t ON t.id = v."templateId" AND t."companyId" = ${scope.companyId} AND t."productId" = ${scope.productId}
    WHERE a."divisionId" IN (${Prisma.join(scope.divisionIds)})
      ${scope.opportunity ? Prisma.sql`AND t.code = ${scope.opportunity}` : Prisma.empty}
      ${page?.status ? Prisma.sql`AND w.status = ${page.status}` : Prisma.empty}
      ${page?.after ? Prisma.sql`AND w.id > ${page.after}` : Prisma.empty}
      ${page?.assignmentId ? Prisma.sql`AND a.id = ${page.assignmentId}` : Prisma.empty}
      ${page?.search ? Prisma.sql`AND EXISTS (SELECT 1 FROM "Person" n WHERE n.id = p."personId" AND strpos(n."displayName", ${page.search}) > 0)` : Prisma.empty}`;
}

function movements(scope: Scope, page?: WalletPage, through?: Date) {
  return Prisma.sql`WITH wallets AS (${wallets(scope, page)}), earned AS (
    SELECT w.id, w.currency, l."amountMinor" AS amount, l."createdAt" AS at FROM wallets w
    JOIN "NiceJobsWalletLedger" l ON l."walletId" = w.id AND l.currency = w.currency
    WHERE l.status = 'POSTED' AND l.type IN ('CREDIT','ADJUSTMENT','REVERSAL')
      ${through ? Prisma.sql`AND l."createdAt" <= ${through}` : Prisma.empty}
  ), movements AS (
    SELECT * FROM earned UNION ALL
    SELECT w.id, w.currency, -s."amountMinor", r."verifiedAt" FROM wallets w
    JOIN "NiceJobsSettlementStatement" s ON s."walletId" = w.id AND s.currency = w.currency AND s.status = 'APPROVED'
    JOIN "NiceJobsPayoutIntent" i ON i."statementId" = s.id JOIN "NiceJobsPaymentReceipt" r ON r."intentId" = i.id
    WHERE EXISTS (SELECT 1 FROM earned e WHERE e.id = w.id)
      ${through ? Prisma.sql`AND r."verifiedAt" <= ${through}` : Prisma.empty}
  )`;
}

export async function readIncentiveLiabilities(
  db: Prisma.TransactionClient, companyId: string, productId: string, divisionIds: string[], opportunity?: LaunchOpportunityCode,
): Promise<{ currency: string; amountMinor: string }[] | null> {
  if (!divisionIds.length) return null;
  const rows = await db.$queryRaw`${movements({ companyId, productId, divisionIds, opportunity })}
    SELECT currency, sum(amount)::text AS "amountMinor" FROM movements GROUP BY currency ORDER BY currency`;
  return currencyTotals.parse(rows);
}

export async function readLiabilityWalletPage(db: Prisma.TransactionClient, scope: Scope, page: WalletPage) {
  if (!scope.divisionIds.length) return [];
  const rows = await db.$queryRaw`${movements(scope, page)}
    SELECT id AS "walletId", sum(amount)::text AS "outstandingMinor" FROM movements GROUP BY id ORDER BY id LIMIT ${page.limit}`;
  return walletAmounts.parse(rows);
}

export async function readLiabilityTrend(db: Prisma.TransactionClient, scope: Scope, period: ReturnType<typeof dashboardPeriod>, asOf: Date) {
  if (!scope.divisionIds.length) return null;
  const boundaries = period.buckets.map(b => Prisma.sql`${new Date(b.from)}::timestamptz`);
  const through = new Date(Math.min(asOf.getTime(), Date.parse(period.endExclusive) - 1));
  const rows = await db.$queryRaw`${movements(scope, undefined, through)}
    SELECT currency, width_bucket(at, ARRAY[${Prisma.join(boundaries)}]) - 1 AS bucket, sum(amount)::text AS "amountMinor"
    FROM movements GROUP BY currency, bucket`;
  const changes = z.array(z.object({ currency: z.string(), bucket: z.number().int(), amountMinor: minorUnits })).parse(rows);
  return [...new Set(changes.map(change => change.currency))].sort().map(currency => {
    const movements = new Map(changes.filter(change => change.currency === currency).map(change => [change.bucket, BigInt(change.amountMinor)]));
    let total = movements.get(-1) ?? 0n;
    return { currency, buckets: period.buckets.map((range, index) => {
      total += movements.get(index) ?? 0n;
      return { ...range, amountMinor: total.toString() };
    }) };
  });
}
