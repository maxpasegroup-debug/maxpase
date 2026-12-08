import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { createEmployeeService } from "./employee";
import { independentAdmissionReviewer } from "./independent-review";
import { managementDivisionIds } from "./management-scope";
import { launchOpportunities } from "./in-house-opportunity";
import { opportunityAssignments } from "./executive-outcomes";

const id = z.string().trim().min(1).max(200);
const filters = z.object({
  companyId: id.optional(), divisionId: id.optional(), search: z.string().trim().max(200).default(""),
  cursor: z.string().max(240).optional(), limit: z.number().int().min(1).max(100).default(25),
}).strict();
const admissionFilters = filters.extend({
  status: z.enum(["PENDING_VERIFICATION", "VERIFIED", "REJECTED", "REVERSED"]).optional(),
  opportunity: z.enum(launchOpportunities.map(option => option.code)).optional(),
  admissionQueue: z.literal("pending").optional(),
  evidence: z.enum(["LINKED", "VERIFIED", "MISSING"]).optional(),
  enquiry: z.enum(["LINKED", "UNLINKED"]).optional(),
});
const auditFilters = filters.extend({ result: z.enum(["SUCCESS", "FAILURE", "DENIED"]).optional() });

function olderThan(cursor: string | undefined, field: "recordedAt" | "createdAt") {
  if (!cursor) return {};
  const [instant, lastId, ...rest] = cursor.split("|");
  const date = new Date(instant);
  if (!lastId || rest.length || !Number.isFinite(date.getTime()) || date.toISOString() !== instant) {
    throw new z.ZodError([{ code: "custom", path: ["cursor"], message: "The history page reference is invalid" }]);
  }
  return { OR: [{ [field]: { lt: date } }, { [field]: date, id: { lt: lastId } }] };
}

export function createAdminHistory(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;

  async function admissions(userId: string, raw: unknown = {}) {
    const q = admissionFilters.parse(raw);
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      if (q.admissionQueue && q.status && q.status !== "PENDING_VERIFICATION") throw new AccessError("Pending verification queue unavailable for this status");
      const required = ["nicejobs.finance.reconcile", ...(q.enquiry ? ["nicejobs.lead.pool.read"] : []), ...(q.admissionQueue ? ["nicejobs.command.read"] : [])];
      const allIds = managementDivisionIds(b.ctx, b.company.id, undefined, ...required);
      const ids = allIds.filter(id => !q.divisionId || id === q.divisionId);
      if (!ids.length || q.companyId && q.companyId !== b.company.id) throw new AccessError("Admission history unavailable");
      const divisions = await db.organization.findMany({ where: { id: { in: allIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
      const assignment = opportunityAssignments(b.company.id, b.product.id, ids, q.opportunity);
      const events = { companyId: b.company.id, referral: { companyId: b.company.id, assignment } };
      const terms = { contains: q.search, mode: "insensitive" } as const;
      const scope: Prisma.NiceJobsAdmissionWhereInput = {
        companyId: b.company.id, referral: { companyId: b.company.id, version: assignment.version, assignment },
        ...(q.admissionQueue && { status: "PENDING_VERIFICATION" }),
        ...(q.enquiry === "LINKED" && { enquiryId: { not: null } }),
        ...(q.enquiry === "UNLINKED" && { enquiryId: null }),
        ...(q.evidence && { sourceEvents: q.evidence === "MISSING" ? { none: events } : { some: { ...events, ...(q.evidence === "VERIFIED" && { status: "VERIFIED" }) } } }),
        ...(q.search && { OR: [
          { id: q.search }, { externalAdmissionId: terms }, { externalApplicationId: terms }, { eventReference: terms },
        ] }),
      };
      const where = { ...scope, status: q.admissionQueue ? "PENDING_VERIFICATION" : q.status, AND: [olderThan(q.cursor, "recordedAt")] };
      const totals = await db.niceJobsAdmission.groupBy({ by: ["status"], where: scope, _count: true });
      const statusCounts: Record<string, number> = Object.fromEntries(totals.map(row => [row.status, row._count]));
      const rows = await db.niceJobsAdmission.findMany({ where, orderBy: [{ recordedAt: "desc" }, { id: "desc" }], take: q.limit + 1,
        select: {
          id: true, externalAdmissionId: true, externalApplicationId: true, enquiryId: true, eventReference: true,
          evidenceReference: true, verificationEvidenceReference: true, status: true, recordedAt: true, verifiedAt: true,
          recordedByUserId: true, recordedBy: { select: { personId: true } },
          referral: { select: { assignment: { select: {
            divisionId: true, profile: { select: { personId: true } }, version: { select: { title: true } },
          } } } },
          sourceEvents: { where: events, orderBy: [{ receivedAt: "desc" }, { id: "desc" }], take: 6,
            select: { id: true, eventType: true, status: true, receivedAt: true } },
        },
      });
      const leadIds = b.ctx.organizationIds("nicejobs.lead.pool.read");
      const records = rows.slice(0, q.limit).map(row => {
        const a = row.referral.assignment;
        return { id: row.id, externalAdmissionId: row.externalAdmissionId, externalApplicationId: row.externalApplicationId,
          eventReference: row.eventReference, evidenceReference: row.evidenceReference, verificationEvidenceReference: row.verificationEvidenceReference,
          status: row.status, recordedAt: row.recordedAt, verifiedAt: row.verifiedAt,
          enquiryId: leadIds.includes(a.divisionId) ? row.enquiryId : null, divisionId: a.divisionId,
          opportunity: a.version.title, sourceEvents: row.sourceEvents.slice(0, 5), moreEvents: row.sourceEvents.length > 5,
          canVerify: row.status === "PENDING_VERIFICATION" && row.recordedByUserId !== userId && independentAdmissionReviewer(b.personId, row.recordedBy.personId, a.profile.personId),
        };
      });
      const last = records.at(-1);
      return { records, divisions, statusCounts, canFilterEnquiries: ids.some(id => leadIds.includes(id)), companyId: b.company.id,
        nextCursor: rows.length > q.limit && last ? last.recordedAt.toISOString() + "|" + last.id : null };
    });
  }

  async function audit(userId: string, raw: unknown = {}) {
    const q = auditFilters.parse(raw);
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const grants = ["nicejobs.command.read", "audit.read"];
      const allIds = managementDivisionIds(b.ctx, b.company.id, undefined, ...grants);
      const ids = allIds.filter(id => !q.divisionId || id === q.divisionId);
      if (!q.divisionId && grants.every(key => b.ctx.organizationIds(key).includes(b.company.id))) ids.push(b.company.id);
      if (!ids.length || q.companyId && q.companyId !== b.company.id) throw new AccessError("Audit history unavailable");
      const divisions = await db.organization.findMany({ where: { id: { in: allIds } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
      const text = { contains: q.search, mode: "insensitive" } as const;
      const rows = await db.auditEvent.findMany({
        where: { organizationId: { in: ids }, action: { startsWith: "nicejobs." }, result: q.result,
          AND: [olderThan(q.cursor, "createdAt"), ...(q.search ? [{ OR: [
            { id: q.search }, { action: text }, { entityType: text }, { entityId: text }, { actorUserId: q.search },
          ] }] : [])] },
        select: { id: true, createdAt: true, action: true, result: true, entityType: true, entityId: true, actorUserId: true, organization: { select: { name: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1,
      });
      const records = rows.slice(0, q.limit), last = records.at(-1);
      return { records, divisions, companyId: b.company.id, nextCursor: rows.length > q.limit && last ? last.createdAt.toISOString() + "|" + last.id : null };
    });
  }
  return { admissions, audit };
}

export const adminHistory = createAdminHistory();
