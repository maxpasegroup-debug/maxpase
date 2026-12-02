import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { LaunchOpportunityCode } from "./in-house-opportunity";

type FunnelScope = { companyId: string; productId: string; divisionIds: string[]; opportunity?: LaunchOpportunityCode };
type CohortPeriod = { from: string; to: string; endExclusive: string };
const count = z.number().int().nonnegative();
const totals = z.array(z.object({ enquiries: count, recorded: count, verified: count })).max(1);

export async function readEnquiryFunnel(db: Prisma.TransactionClient, scope: FunnelScope, period: CohortPeriod, asOf: Date) {
  if (!scope.divisionIds.length) return null;
  const rows = await db.$queryRaw`
    SELECT count(*)::int AS enquiries, count(*) FILTER (WHERE stage.recorded)::int AS recorded,
           count(*) FILTER (WHERE stage.verified)::int AS verified
    FROM "NiceJobsLead" l
    JOIN LATERAL (SELECT "workerAssignmentId" FROM "NiceJobsLeadActivity"
      WHERE "leadId" = l.id AND kind = 'CREATE' AND "createdAt" <= ${asOf}
      ORDER BY "createdAt", id LIMIT 1) intake ON true
    JOIN "NiceJobsAssignment" a ON a.id = intake."workerAssignmentId" AND a."divisionId" = l."divisionId"
    JOIN "NiceJobsWorkerProfile" p ON p.id = a."profileId" AND p."companyId" = ${scope.companyId}
    JOIN "NiceJobsVersion" v ON v.id = a."versionId"
    JOIN "NiceJobsTemplate" t ON t.id = v."templateId" AND t."companyId" = ${scope.companyId} AND t."productId" = ${scope.productId}
    CROSS JOIN LATERAL (
      SELECT count(*) > 0 AS recorded, bool_or(d.status = 'VERIFIED' AND d."verifiedAt" BETWEEN d."recordedAt" AND ${asOf}
        AND d."verificationEvidenceReference" ~ '[^[:space:]]'
        AND verifier."personId" <> recorder."personId" AND verifier."personId" <> p."personId"
        AND verifier."personId" ~ '[^[:space:]]' AND recorder."personId" ~ '[^[:space:]]' AND p."personId" ~ '[^[:space:]]'
        AND verifier.id <> recorder.id) AS verified
      FROM "NiceJobsAdmission" d JOIN "NiceJobsReferralLink" r ON r.id = d."referralId"
        AND r."companyId" = ${scope.companyId} AND r."assignmentId" = a.id AND r."versionId" = v.id
      LEFT JOIN "User" recorder ON recorder.id = d."recordedByUserId"
      LEFT JOIN "User" verifier ON verifier.id = d."verifiedByUserId"
      WHERE d."enquiryId" = l.id AND d."companyId" = ${scope.companyId} AND d."recordedAt" BETWEEN l."createdAt" AND ${asOf}
    ) stage
    WHERE l."companyId" = ${scope.companyId} AND l."divisionId" IN (${Prisma.join(scope.divisionIds)})
      AND l."createdAt" >= ${new Date(period.from)} AND l."createdAt" < ${new Date(period.endExclusive)} AND l."createdAt" <= ${asOf}
      ${scope.opportunity ? Prisma.sql`AND t.code = ${scope.opportunity}` : Prisma.empty}`;
  const stages = totals.parse(rows)[0] ?? { enquiries: 0, recorded: 0, verified: 0 };
  return { from: period.from, to: period.to, ...stages };
}
