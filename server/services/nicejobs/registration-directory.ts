import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { applicantRoleKey } from "./applicant-access";
import { registrationAdminAccess, registrationGrants } from "./registration-admin-access";
import { reviewStatuses } from "./registration";

import { automaticApprovalStatus } from "./registration-approval";

export const incompleteStates = ["DRAFT", "DOCUMENT_REVIEW", "DOCUMENT_ACCEPTANCE"];
export const directoryStatuses = ["ALL", "SUBMITTED", "INCOMPLETE", "INTRODUCTION_REQUIRED", "DRAFT", "DOCUMENT_REVIEW", "DOCUMENT_ACCEPTANCE", automaticApprovalStatus, ...reviewStatuses] as const;
export const directoryQuery = z.object({ status: z.enum(directoryStatuses).default("ALL"), search: z.string().trim().max(120).default(""),
  after: z.string().min(1).max(200).optional() }).strict();

function legacy(divisionId: string): Prisma.UserWhereInput {
  return { niceJobsRegistration: null, person: { memberships: { some: { organizationId: divisionId, roles: { some: { role: { key: applicantRoleKey } } } } } } };
}
const manualReviewStates: Record<string, string> = {
  [automaticApprovalStatus]: "SCHEDULED", PENDING: "AWAITING_REVIEWER", UNDER_REVIEW: "IN_PROGRESS", ADDITIONAL_INFORMATION_REQUIRED: "AWAITING_APPLICANT",
  APPROVED: "APPROVED_BY_REVIEWER", REJECTED: "REJECTED_BY_REVIEWER"
};
const personFields = { displayName: true, niceJobsId: true, phone: true };
function scopeFor(divisionId: string, status: typeof directoryStatuses[number]): Prisma.UserWhereInput {
  if (status === "SUBMITTED") return { niceJobsRegistration: { divisionId, submittedAt: { not: null } } };
  if (status === "INTRODUCTION_REQUIRED") return legacy(divisionId);
  const registered = { niceJobsRegistration: { divisionId, ...(status !== "ALL" && { status: status === "INCOMPLETE" ? { in: incompleteStates } : status }) } };
  return status === "INCOMPLETE" || status === "ALL" ? { OR: [registered, legacy(divisionId)] } : registered;
}

export function registeredParticipantWhere(divisionId: string): Prisma.UserWhereInput {
  return {status:"ACTIVE", person:{status:"ACTIVE"}, AND:[scopeFor(divisionId, "ALL")]};
}

export function createRegistrationDirectory(client: PrismaClient = prisma) {
  async function list(actor: string, raw: unknown) {
    const q = directoryQuery.parse(raw);
    const { divisionId } = await registrationAdminAccess(client, actor);
    const term = { contains: q.search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    const [rows, counts, missing] = await Promise.all([
      client.user.findMany({ where: { AND: [scopeFor(divisionId, q.status),
        ...(q.search ? [{ OR: [{ email: term }, { person: { displayName: term } }] }] : [])], ...(q.after && { id: { gt: q.after } }) },
        select: { id: true, email: true, createdAt: true, person: { select: { displayName: true } }, niceJobsRegistration: {
          select: { status: true, submittedAt: true, eligibility: true, reviewerUserId: true, documents: { select: { acceptedAt: true } } } } },
        orderBy: { id: "asc" }, take: 26 }),
      client.niceJobsRegistration.groupBy({ by: ["status"], where: { divisionId }, _count: { _all: true, submittedAt: true } }),
      client.user.count({ where: legacy(divisionId) })
    ]);
    const totals = Object.fromEntries(counts.map(row => [row.status, row._count._all]));
    const applications = rows.slice(0, 25).map(u => {
      const r = u.niceJobsRegistration;
      return { userId: u.id, name: u.person?.displayName || u.email, email: u.email, registeredAt: u.createdAt,
        status: r?.status ?? "INTRODUCTION_REQUIRED", eligibility: r?.eligibility ? JSON.parse(r.eligibility).status as string : "NOT_CHECKED",
        accepted: r?.documents.filter(doc => doc.acceptedAt).length ?? 0,
        review: r?.status === "APPROVED" && !r.reviewerUserId ? "AUTOMATIC_APPROVAL" : (manualReviewStates[r?.status ?? ""] ?? "NOT_STARTED") };
    });
    return { applications, next: rows.length > 25 ? rows[24].id : null, overview: {
      total: counts.reduce((sum, row) => sum + row._count.submittedAt, 0), pending: totals.PENDING ?? 0, underReview: totals.UNDER_REVIEW ?? 0,
      approved: totals.APPROVED ?? 0, rejected: totals.REJECTED ?? 0, incomplete: incompleteStates.reduce((sum, s) => sum + (totals[s] ?? 0), missing) } };
  }
  async function detail(actor: string, userId: string, historyPage = 1) {
    const { divisionId, can } = await registrationAdminAccess(client, actor);
    const person = await client.user.findFirstOrThrow({ where: { id: userId, ...scopeFor(divisionId, "ALL") },
      select: { id: true, email: true, jobsPhone: true, createdAt: true, person: { select: personFields }, niceJobsRegistration: {
        include: { documents: { orderBy: { key: "desc" } }, reviewer: { select: { email: true } } } } } });
    const events = await client.auditEvent.findMany({ where: { organizationId: divisionId, entityId: userId,
      OR: [{ entityType: "NiceJobsRegistration" }, { entityType: "User", action: "nicejobs.applicant.registered" }] },
      select: { id: true, action: true, createdAt: true, metadata: true, actorUser: { select: { email: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 26, skip: (z.number().int().min(1).max(100000).parse(historyPage) - 1) * 25 });
    return { applicant: person, history: events.slice(0, 25), moreHistory: events.length > 25,
      permissions: { approve: can(registrationGrants.approve), reject: can(registrationGrants.reject), evaluate: can(registrationGrants.evaluate) } };
  }
  async function reviewCounts(actor: string, selectedDivision?: string) {
    const { divisionId } = await registrationAdminAccess(client, actor);
    if (selectedDivision && selectedDivision !== divisionId) return null;
    const rows = await client.niceJobsRegistration.groupBy({ by: ["status"], where: { divisionId, status: { in: ["PENDING", "UNDER_REVIEW"] } }, _count: true });
    return { pending: rows.find(row => row.status === "PENDING")?._count ?? 0, underReview: rows.find(row => row.status === "UNDER_REVIEW")?._count ?? 0 };
  }
  return { list, detail, reviewCounts };
}
export const registrationDirectory = createRegistrationDirectory();
