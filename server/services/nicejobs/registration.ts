import type { NiceJobsRegistration, Prisma, PrismaClient } from "@prisma/client";
import type { RegistrationIntroduction } from "../auth/jobs-intro-proof";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { requirePortalAccess } from "@server/services/portals/policy";
import { plainText } from "@server/services/security/plain-text";
import { aboutYouInput, submittedProfile, writeApplicantProfile } from "./candidate-about-you";
import { evaluate, type Answers } from "./application-configuration";
import { registrationAdminAccess, registrationGrants } from "./registration-admin-access";
import { currentRegistrationDocuments } from "./registration-documents";
import { NiceJobsError } from "./input";

export const reviewDecisions = ["UNDER_REVIEW", "APPROVED", "REJECTED", "ADDITIONAL_INFORMATION_REQUIRED"] as const;
export const reviewStatuses = ["PENDING", ...reviewDecisions] as const;
export const registrationDraft = z.object({
  aboutYou: z.union([aboutYouInput, z.literal("")]), age: z.string().max(3),
  education: plainText(160), location: plainText(160), minutes: z.string().max(3), experience: plainText(800)
});
export { registrationStep, registrationPath } from "./registration-access";
type DB = Prisma.TransactionClient;
type Row = Pick<NiceJobsRegistration, "userId" | "divisionId" | "revision">;
function audit(db: DB, row: Row, actor: string | null, action: string, metadata: Prisma.InputJsonObject) {
  return db.auditEvent.create({ data: buildAuditEventData({ actorUserId: actor, organizationId: row.divisionId,
    entityType: "NiceJobsRegistration", entityId: row.userId, action: "nicejobs.registration." + action,
    result: "SUCCESS", metadata: { revision: row.revision + 1, ...metadata } }) });
}
async function change(db: DB, row: Row, data: Prisma.NiceJobsRegistrationUncheckedUpdateManyInput) {
  const updated = await db.niceJobsRegistration.updateMany({ where: { userId: row.userId, revision: row.revision },
    data: { ...data, revision: { increment: 1 } } });
  if (!updated.count) throw new NiceJobsError("Your application changed. Refresh the page to continue.");
}
function requireRevision(row: Row, revision: number) {
  if (row.revision !== revision) throw new NiceJobsError("Your application changed. Refresh the page to continue.");
}
function approval(email: string, now: Date) {
  return { status: "APPROVED", decidedAt: now, emailRecipient: email, emailStatus: "QUEUED", emailNextAttemptAt: now };
}
export function createRegistrationService(client: PrismaClient = prisma, rules = () => process.env.NICEJOBS_REGISTRATION_ELIGIBILITY) {
  async function begin(userId: string, introduction: RegistrationIntroduction) {
    await client.$transaction(async db => {
      const { divisionId } = await requirePortalAccess(db, userId, "jobs");
      await db.niceJobsRegistration.upsert({ where: { userId }, update: {}, create: { userId, divisionId, ...introduction } });
    });
  }
  const read = (userId: string) => client.niceJobsRegistration.findUnique({ where: { userId }, include: { documents: { orderBy: { key: "desc" } } } });
  async function retryConfirmation(actor: string, userId: string, admin: boolean, resendRevision?: number) {
    return client.$transaction(async db => {
      if (!admin && actor !== userId) throw new AccessError("Application unavailable.");
      const divisionId = admin ? (await registrationAdminAccess(db, actor)).divisionId : undefined;
      const row = await db.niceJobsRegistration.findFirstOrThrow({ where: { userId, divisionId } });
      if (row.status !== "APPROVED") throw new NiceJobsError("Your application must be approved first.");
      if (resendRevision !== undefined) {
        if (!admin) throw new AccessError("An administrator must authorize another confirmation.");
        requireRevision(row, resendRevision);
        if (!row.emailProviderId || !row.emailSentAt) throw new NiceJobsError("A confirmation is already outstanding.");
        if (["SUPPRESSED", "COMPLAINED"].includes(row.emailStatus ?? "")) throw new NiceJobsError("Delivery to this address is suppressed.");
        await change(db, row, { emailGeneration: { increment: 1 }, emailStatus: "QUEUED", emailProviderId: null, emailFirstAttemptAt: null, emailNextAttemptAt: new Date() });
        await audit(db, row, actor, "confirmation_resend_requested", { previousReceipt: row.emailProviderId, previousStatus: row.emailStatus,
          previousSentAt: row.emailSentAt.toISOString(), generation: row.emailGeneration + 1 });
        return true;
      }
      if (row.emailProviderId) return false;
      if (row.emailStatus === "NEEDS_RECONCILIATION") throw new NiceJobsError("This confirmation requires provider reconciliation before another attempt.");
      const scheduled = await db.niceJobsRegistration.updateMany({ where: { userId, status: "APPROVED", emailProviderId: null,
        emailStatus: { in: ["QUEUED", "RETRYING"] }, emailNextAttemptAt: row.emailNextAttemptAt },
        data: { emailNextAttemptAt: new Date() } });
      if (scheduled.count) await audit(db, row, actor, "confirmation_retry_requested", { revision: row.revision });
      return true;
    });
  }
  async function save(userId: string, revision: number, raw: unknown, consent: unknown, submit: boolean) {
    const updates = registrationDraft.partial().strict().parse(raw);
    return client.$transaction(async db => {
      const row = await db.niceJobsRegistration.findUniqueOrThrow({ where: { userId }, include: { applicant: { include: { person: true } } } });
      requireRevision(row, revision);
      if (!["DRAFT", "ADDITIONAL_INFORMATION_REQUIRED"].includes(row.status)) throw new NiceJobsError("This application is already submitted.");
      if (!submit) {
        const previous = JSON.parse(row.answers);
        const draft = { ...previous, ...previous.draft, ...updates };
        delete draft.draft;
        const saved = row.status === "ADDITIONAL_INFORMATION_REQUIRED" ? { ...JSON.parse(row.answers), draft } : draft;
        await change(db, row, { answers: JSON.stringify(saved) });
        return row.revision + 1;
      }
      const { aboutYou, ...fields } = registrationDraft.strict().parse(updates);
      const profile = submittedProfile.parse({ ...fields, consent });
      const person = row.applicant.person;
      if (!person || !person.displayName || !row.applicant.email || !(row.applicant.jobsPhone || person.phone)) throw new NiceJobsError("Your account needs a name, mobile number and email.");
      const now = new Date();
      const resubmit = row.status === "ADDITIONAL_INFORMATION_REQUIRED";
      const answers = { ...profile, aboutYou: aboutYouInput.parse(aboutYou), name: person.displayName, email: row.applicant.email, phone: row.applicant.jobsPhone || person.phone! };
      await writeApplicantProfile(db, userId, person.id, row.divisionId, person.metadata, answers.aboutYou, profile, now);
      await change(db, row, { answers: JSON.stringify(answers), submittedAt: now, status: resubmit ? "PENDING" : "DOCUMENT_REVIEW",
        ...(resubmit ? { eligibility: JSON.stringify(check(answers)), reviewerUserId: null, remarks: null, decidedAt: null } : {}) });
      if (!resubmit) await db.niceJobsRegistrationDocument.createMany({ data: (await currentRegistrationDocuments(db)).map(doc => ({ ...doc, userId })) });
      await audit(db, row, userId, resubmit ? "resubmitted" : "submitted", {});
      return row.revision + 1;
    });
  }
  function check(answers: Answers) {
    let eligibility: unknown;
    try { eligibility = JSON.parse(rules() || "null"); } catch { /* Missing or malformed rules require review. */ }
    return evaluate({ eligibility }, answers, "eligibility");
  }
  async function reviewDocument(userId: string, key: string, version: string, revision: number, acceptance?: { sessionId: string }) {
    await client.$transaction(async db => {
      const row = await db.niceJobsRegistration.findUniqueOrThrow({ where: { userId } });
      requireRevision(row, revision);
      if (row.status !== "DOCUMENT_REVIEW") throw new NiceJobsError("Submit your application before reviewing the documents.");
      const doc = await db.niceJobsRegistrationDocument.findUnique({ where: { userId_key_version: { userId, key, version } } });
      if (!doc || doc.acceptedAt || (doc.reviewedAt && !acceptance)) throw new NiceJobsError("Open the current document and review it again.");
      const now = new Date();
      await db.niceJobsRegistrationDocument.update({ where: { userId_key_version: { userId, key, version } },
        data: { reviewedAt: doc.reviewedAt ?? now, ...(acceptance && { acceptedAt: now }) } });
      const remaining = await db.niceJobsRegistrationDocument.count({ where: { userId, reviewedAt: null } });
      await change(db, row, { status: remaining ? "DOCUMENT_REVIEW" : "DOCUMENT_ACCEPTANCE" });
      if (!doc.reviewedAt) await audit(db, row, userId, "document_reviewed", { key, version });
      if (acceptance) await audit(db, row, userId, "document_accepted", { key, version, sessionId: acceptance.sessionId, acceptedAt: now.toISOString() });
    });
  }
  async function accept(userId: string, revision: number, versions: Record<string, unknown>, sessionId: string) {
    return client.$transaction(async db => {
      const row = await db.niceJobsRegistration.findUniqueOrThrow({ where: { userId }, include: { documents: true, applicant: { select: { email: true } } } });
      requireRevision(row, revision);
      if (row.status !== "DOCUMENT_ACCEPTANCE" || row.documents.length !== 2 ||
          row.documents.some(d => !d.reviewedAt || versions[d.key] !== d.version)) {
        throw new NiceJobsError("Review and explicitly accept both document versions to continue.");
      }
      const now = new Date(), result = check(JSON.parse(row.answers));
      const approved = result.status === "ELIGIBLE";
      await change(db, row, { ...(approved ? approval(row.applicant.email, now) : { status: "PENDING" }), eligibility: JSON.stringify(result) });
      await db.niceJobsRegistrationDocument.updateMany({ where: { userId, acceptedAt: null }, data: { acceptedAt: now } });
      await audit(db, row, userId, "documents_accepted", { sessionId, acceptedAt: now.toISOString(),
        documents: row.documents.map(d => ({ key: d.key, title: d.title, version: d.version, accepted: true, acceptedAt: (d.acceptedAt ?? now).toISOString() })) });
      await audit(db, row, null, approved ? "auto_approved" : "queued", { eligibility: result.status });
      return approved;
    });
  }
  async function decide(actor: string, userId: string, revision: number, decision: string, remarks: unknown) {
    const status = z.enum(reviewDecisions).parse(decision);
    const required = status === "REJECTED" || status === "ADDITIONAL_INFORMATION_REQUIRED";
    const reason = plainText(1000, required ? 1 : 0).parse(remarks ?? "");
    await client.$transaction(async db => {
      const { divisionId } = await registrationAdminAccess(db, actor, status === "APPROVED" ? registrationGrants.approve : status === "REJECTED" ? registrationGrants.reject : undefined);
      if (actor === userId) throw new AccessError("An independent reviewer is required.");
      const row = await db.niceJobsRegistration.findFirstOrThrow({ where: { userId, divisionId }, include: { applicant: { select: { email: true } } } });
      requireRevision(row, revision);
      if (!["PENDING", "UNDER_REVIEW"].includes(row.status)) throw new NiceJobsError("This application is no longer awaiting review.");
      const now = new Date();
      await change(db, row, { status, ...(status === "APPROVED" && approval(row.applicant.email, now)), reviewerUserId: actor, decidedAt: now, remarks: reason });
      await audit(db, row, actor, "decision", { previousStatus: row.status, status, remarks: reason });
    });
    return status === "APPROVED";
  }
  async function rerun(actor: string, userId: string, revision: number) {
    return client.$transaction(async db => {
      const { divisionId } = await registrationAdminAccess(db, actor, registrationGrants.evaluate);
      if (actor === userId) throw new AccessError("An independent reviewer is required.");
      const row = await db.niceJobsRegistration.findFirstOrThrow({ where: { divisionId, userId }, include: { applicant: { select: { email: true } } } });
      requireRevision(row, revision);
      if (!["PENDING", "UNDER_REVIEW"].includes(row.status)) throw new NiceJobsError("Eligibility can be checked while an application awaits a decision.");
      const result = check(JSON.parse(row.answers));
      const approved = result.status === "ELIGIBLE";
      await change(db, row, { eligibility: JSON.stringify(result), ...(approved && { ...approval(row.applicant.email, new Date()), reviewerUserId: null, remarks: null }) });
      await audit(db, row, actor, "eligibility_rechecked", { eligibility: result.status, previousStatus: row.status, status: approved ? "APPROVED" : row.status });
      return approved;
    });
  }
  return { begin, save, read, reviewDocument, accept, decide, rerun, retryConfirmation };
}
export const registrationService = createRegistrationService();
