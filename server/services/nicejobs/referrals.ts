import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { workspaceAssignmentChoices } from "./participant-lead-assignments";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { operationalEvent } from "@server/services/domain/operational-events";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";
import { independentAdmissionReviewer } from "./independent-review";
import { managementDivisionIds } from "./management-scope";
import { opportunityProfile } from "./opportunity-configuration";

const id = z.string().trim().min(1).max(200);
const admissionInput = z.object({ token: id, enquiryId: id.optional(), externalApplicationId: id.optional(), externalAdmissionId: id, eventReference: id, evidenceReference: id }).strict();
const decisionInput = z.object({ id, decision: z.enum(["VERIFIED", "REJECTED"]), evidenceReference: id }).strict();

export function createReferralService(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  function reviewScope(b: Awaited<ReturnType<typeof employee.boundary>>) {
    const companyId = b.company.id;
    const divisions = managementDivisionIds(b.ctx, companyId, undefined, "nicejobs.finance.reconcile");
    if (!divisions.length) throw new AccessError("Admission review is unavailable");
    const version = { template: { companyId, productId: b.product.id } };
    return { companyId, version, assignment: { divisionId: { in: divisions }, profile: { companyId }, version } };
  }
  async function assignments(userId: string) {
    return client.$transaction(async db => workspaceAssignmentChoices(db, employee, await employee.boundary(db, userId)));
  }
  async function own(userId: string, assignmentId?: string) {
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId), assignment = await employee.own(db, b, assignmentId === undefined ? undefined : id.parse(assignmentId));
      const version = await db.niceJobsVersion.findUniqueOrThrow({ where: { id: assignment.versionId }, select: { id: true, engagement: true, configuration: true, template: { select: { status: true, publishedVersionId: true } } } });
      const referral = opportunityProfile(version.configuration)?.referral;
      const link = await db.niceJobsReferralLink.findUnique({ where: { assignmentId: assignment.id } });
      if (link && (link.companyId !== b.company.id || link.versionId !== version.id)) throw new AccessError("Referral configuration changed; ask a manager to review the link");
      const outcomes = link ? await db.niceJobsAdmission.groupBy({ by: ["status"], where: { referralId: link.id, companyId: b.company.id }, _count: { _all: true } }) : [];
      const available = version.template.status === "PUBLISHED" && version.template.publishedVersionId === version.id && referral?.status === "CONFIRMED" && !!referral.evidence && (!link || link.status === "ACTIVE" && link.destination === referral.destination);
      return { assignment, link, available, outcomes: Object.fromEntries(outcomes.map(row => [row.status, row._count._all])) };
    });
  }
  async function create(userId: string, assignmentId?: string) {
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId), assignment = await employee.own(db, b, assignmentId === undefined ? undefined : id.parse(assignmentId));
      const version = await db.niceJobsVersion.findUniqueOrThrow({ where: { id: assignment.versionId }, select: { id: true, configuration: true, template: { select: { status: true, publishedVersionId: true } } } });
      const referral = opportunityProfile(version.configuration)?.referral;
      if (version.template.status !== "PUBLISHED" || version.template.publishedVersionId !== version.id || referral?.status !== "CONFIRMED" || !referral.evidence) throw new NiceJobsError("The destination platform has no approved referral configuration");
      const existing = await db.niceJobsReferralLink.findUnique({ where: { assignmentId: assignment.id } });
      if (existing) {
        if (existing.companyId !== b.company.id || existing.versionId !== version.id || existing.destination !== referral.destination || existing.status !== "ACTIVE") throw new AccessError("Referral link needs manager review");
        return linkUrl(existing.destination, existing.token);
      }
      const row = await db.niceJobsReferralLink.create({ data: { assignmentId: assignment.id, versionId: version.id, companyId: b.company.id, destination: referral.destination, token: randomBytes(24).toString("base64url") } });
      await operationalEvent(db, { actorUserId: userId, actorPersonId: b.personId, organizationId: assignment.divisionId, action: "nicejobs.referral.created", entityType: "NiceJobsReferralLink", entityId: row.id, result: "SUCCESS", metadata: { assignmentId: assignment.id, versionId: version.id } });
      return linkUrl(row.destination, row.token);
    });
  }
  async function record(userId: string, raw: unknown) {
    const data = admissionInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const referral = await db.niceJobsReferralLink.findFirst({ where: { ...reviewScope(b), token: data.token, status: "ACTIVE" },
        include: { assignment: { select: { divisionId: true, versionId: true } } } });
      if (!referral || referral.assignment.versionId !== referral.versionId) throw new AccessError("Referral unavailable");
      const ctx = b.ctx;
      await ctx.requireAccess("nicejobs.finance.reconcile", { organizationId: referral.assignment.divisionId });
      if (!ctx.user?.personId) throw new AccessError("An identified human reviewer is required");
      if (data.enquiryId) {
        const divisionId = referral.assignment.divisionId;
        const companyId = referral.companyId;
        await ctx.requireAccess("nicejobs.lead.pool.read", { organizationId: divisionId });
        const createdAt = { lte: new Date() };
        const intake = await db.niceJobsLeadActivity.findFirst({
          where: { leadId: data.enquiryId, kind: "CREATE", createdAt, lead: { companyId, divisionId, createdAt } },
          select: { workerAssignmentId: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });
        if (intake?.workerAssignmentId !== referral.assignmentId) {
          throw new NiceJobsError("Choose a participant enquiry created under this referral’s original assignment.");
        }
      }
      const existing = await db.niceJobsAdmission.findUnique({ where: { eventReference: data.eventReference } });
      if (existing) {
        if (existing.referralId !== referral.id || existing.companyId !== referral.companyId || (existing.enquiryId ?? null) !== (data.enquiryId ?? null) || existing.externalAdmissionId !== data.externalAdmissionId || existing.externalApplicationId !== (data.externalApplicationId ?? null) || existing.evidenceReference !== data.evidenceReference) throw new NiceJobsError("Conflicting admission event reference");
        return existing;
      }
      const row = await db.niceJobsAdmission.create({ data: { referralId: referral.id, companyId: referral.companyId, enquiryId: data.enquiryId, externalApplicationId: data.externalApplicationId, externalAdmissionId: data.externalAdmissionId, eventReference: data.eventReference, evidenceReference: data.evidenceReference, recordedByUserId: userId } });
      // Company events may arrive before the human records the admission. Attach only
      // receipts already matched to this same referral and external admission.
      await db.niceJobsSourceEvent.updateMany({ where: { companyId: referral.companyId, referralId: referral.id, externalAdmissionId: data.externalAdmissionId, admissionId: null }, data: { admissionId: row.id } });
      await operationalEvent(db, { actorUserId: userId, actorPersonId: ctx.user?.personId, organizationId: referral.assignment.divisionId, action: "nicejobs.admission.recorded", entityType: "NiceJobsAdmission", entityId: row.id, result: "SUCCESS", reference: `nicejobs-admission:${row.id}:recorded`, metadata: { referralId: referral.id, status: row.status, ...(data.enquiryId && { enquiryId: data.enquiryId }) } });
      return row;
    });
  }
  async function decide(userId: string, raw: unknown) {
    const data = decisionInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const row = await db.niceJobsAdmission.findFirst({ where: { id: data.id, companyId: b.company.id, referral: reviewScope(b) },
        include: { recordedBy: { select: { personId: true } }, referral: { include: { assignment: { select: { divisionId: true, versionId: true, profile:{select:{personId:true}} } } } } } });
      if (!row || row.referral.versionId !== row.referral.assignment.versionId) throw new AccessError("Admission unavailable");
      const ctx = b.ctx;
      await ctx.requireAccess("nicejobs.finance.reconcile", { organizationId: row.referral.assignment.divisionId });
      if (!ctx.user?.personId || row.recordedByUserId === userId || !independentAdmissionReviewer(ctx.user.personId, row.recordedBy.personId, row.referral.assignment.profile.personId)) throw new AccessError("An independent human verifier is required");
      if (row.status !== "PENDING_VERIFICATION") throw new NiceJobsError("Admission decision was already recorded");
      const updated = await db.niceJobsAdmission.updateMany({ where: { id: row.id, status: "PENDING_VERIFICATION", verifiedByUserId: null }, data: { status: data.decision, verificationEvidenceReference: data.evidenceReference, verifiedByUserId: userId, verifiedAt: new Date() } });
      if (updated.count !== 1) throw new NiceJobsError("Admission changed; refresh before retrying");
      await operationalEvent(db, { actorUserId: userId, actorPersonId: ctx.user?.personId, organizationId: row.referral.assignment.divisionId, action: "nicejobs.admission." + data.decision.toLowerCase(), entityType: "NiceJobsAdmission", entityId: row.id, result: "SUCCESS", reference: `nicejobs-admission:${row.id}:${data.decision.toLowerCase()}`, metadata: { referralId: row.referralId, decision: data.decision, evidenceReference: data.evidenceReference } });
      return db.niceJobsAdmission.findUniqueOrThrow({ where: { id: row.id } });
    });
  }
  async function queue(userId: string) {
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId), ctx = b.ctx;
      const rows = await db.niceJobsAdmission.findMany({ where: { companyId: b.company.id, referral: reviewScope(b) }, select: { id: true, enquiryId: true, externalApplicationId: true, externalAdmissionId: true, eventReference: true, evidenceReference: true, verificationEvidenceReference: true, status: true, recordedAt: true, recordedByUserId: true, recordedBy:{select:{personId:true}}, verifiedAt: true, referral: { select: { versionId: true, assignment: { select: { divisionId: true, versionId: true, profile:{select:{personId:true}},version: { select: { title: true } } } } } } }, orderBy: [{ recordedAt: "desc" }, { id: "desc" }], take: 50 });
      const leadDivisions = new Set(ctx.organizationIds("nicejobs.lead.pool.read"));
      return rows.filter(row => row.referral.versionId === row.referral.assignment.versionId).map(row => ({
        ...row, enquiryId: leadDivisions.has(row.referral.assignment.divisionId) ? row.enquiryId : null,
        canVerify: row.recordedByUserId !== userId && independentAdmissionReviewer(ctx.user?.personId, row.recordedBy.personId, row.referral.assignment.profile.personId),
      }));
    });
  }
  return { assignments, own, create, record, decide, queue };
}

export function linkUrl(destination: string, token: string) {
  const url = new URL(destination);
  if (url.protocol !== "https:" || url.username || url.password || url.searchParams.has("ref")) throw new NiceJobsError("Referral destination unavailable");
  url.searchParams.set("ref", token);
  return url.toString();
}

export const referralService = createReferralService();
