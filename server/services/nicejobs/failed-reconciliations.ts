import { Prisma } from "@prisma/client";
import type { LaunchOpportunityCode } from "./in-house-opportunity";

export type FinanceAttentionScope = {
  companyId: string;
  productId: string;
  divisionIds: string[];
  opportunity?: LaunchOpportunityCode;
};

type FailurePage = {
  after?: string;
  search?: string;
  limit: number;
  assignmentId?: string;
};
function failures(scope: FinanceAttentionScope, page?: FailurePage) {
  return Prisma.sql`
    FROM (
      SELECT DISTINCT ON ("organizationId", "entityId") "organizationId", "entityId", reference, status
      FROM "OperationalEvent" WHERE "organizationId" IN (${Prisma.join(scope.divisionIds)})
        AND "projectId" IS NULL AND "entityType" = 'NiceJobsFinance' AND "eventType" = 'nicejobs.finance.reconcile'
      ORDER BY "organizationId", "entityId", "createdAt" DESC, id DESC
    ) last JOIN "NiceJobsFinanceException" f ON f.reference = last.reference
      AND f."walletId" = last."entityId" AND f."divisionId" = last."organizationId"
    JOIN "NiceJobsWallet" w ON w.id = f."walletId"
    JOIN "NiceJobsAssignment" a ON a.id = w."assignmentId" AND a."divisionId" = f."divisionId"
    JOIN "NiceJobsWorkerProfile" p ON p.id = a."profileId" AND p."companyId" = ${scope.companyId}
    JOIN "NiceJobsVersion" v ON v.id = a."versionId"
    JOIN "NiceJobsTemplate" t ON t.id = v."templateId" AND t."productId" = ${scope.productId} AND t."companyId" = ${scope.companyId}
    WHERE last.status = 'FAILED' AND f.code = 'RECONCILIATION_FAILED' AND f."companyId" = ${scope.companyId}
      ${scope.opportunity ? Prisma.sql`AND t.code = ${scope.opportunity}` : Prisma.empty}
      ${page?.assignmentId ? Prisma.sql`AND a.id = ${page.assignmentId}` : Prisma.empty}
      ${page?.search ? Prisma.sql`AND strpos(f.summary, ${page.search}) > 0` : Prisma.empty}
      ${page?.after ? Prisma.sql`AND f.id > ${page.after}` : Prisma.empty}`;
}

export async function countFailedReconciliations(db: Prisma.TransactionClient, scope: FinanceAttentionScope) {
  if (!scope.divisionIds.length) return 0;
  const [row] = await db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${failures(scope)}`;
  return row.total;
}

export async function failedReconciliationIds(db: Prisma.TransactionClient, scope: FinanceAttentionScope, page: FailurePage) {
  if (!scope.divisionIds.length) return [];
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT f.id ${failures(scope, page)} ORDER BY f.id LIMIT ${page.limit}`;
  return rows.map(row => row.id);
}
