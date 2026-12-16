import { createBossService } from "@server/services/group/boss-service";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "@server/services/portals/policy";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { isTimezone } from "@client/lib/timezone";

const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((value) =>
      [...value].every((char) => char.charCodeAt(0) >= 32 || ["\n", "\r", "\t"].includes(char)),
    );
const route = z.object({
  type: z.literal("route"),
  reviewerEmail: z.union([z.literal(""), z.string().trim().email().max(254)]),
});
const request = z.object({
  type: z.literal("request"),
  key: z.string().uuid(),
  subject: text(3, 100),
  message: text(10, 1500),
});
const reply = z.object({ type: z.literal("resolve"), id: z.string().min(1).max(128), response: text(3, 1500) });
const caseCommand = z.object({ id: z.string().min(1).max(128), expectedAt: z.iso.datetime(), reason: text(3, 500) });
const queueStatus = z.enum(["OPEN", "ESCALATED", "RESOLVED"]);
const reviewerEmail = route.shape.reviewerEmail;
const recordingLanguage = z.string().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/);
export const accountCommand = z.discriminatedUnion("type", [
  request,
  reply,
  route,
  caseCommand.extend({ type: z.literal("reassign"), reviewerEmail }),
  caseCommand.extend({ type: z.literal("escalate") }),
  z.object({
    type: z.literal("profile"),
    name: text(2, 80),
    timezone: z.string().refine(isTimezone),
    language: recordingLanguage.optional(),
  }),
  z.object({ type: z.literal("language"), language: recordingLanguage }),
]);

export function participantAccounts(client: PrismaClient = prisma) {
  async function staffAccess(tx: Prisma.TransactionClient, userId: string) {
    const scope = await requirePortalAccess(tx, userId, "jobs");
    await scope.ctx.requireAccess("nicejobs.command.read", { organizationId: scope.divisionId });
    await scope.ctx.requireAccess("operations.process", { organizationId: scope.divisionId });
    return scope;
  }
  async function reviewerFor(tx: Prisma.TransactionClient, email: string, divisionId: string) {
    if (!email) return null;
    const staff = await tx.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true } });
    if (!staff) throw new AccessError("Choose an authorized staff account.");
    const reviewer = await staffAccess(tx, staff.id);
    if (reviewer.divisionId !== divisionId) throw new AccessError("Choose an authorized staff account.");
    return staff.id;
  }
  async function list(userId: string, staff = false, after?: string, status?: string) {
    return client.$transaction(async (tx) => {
      const { companyId } = staff ? await staffAccess(tx, userId) : await requirePortalAccess(tx, userId, "jobs");
      return tx.niceJobsSupportRequest.findMany({
        where: {
          companyId,
          ...(staff ? { status: status ? queueStatus.parse(status) : { in: ["OPEN", "ESCALATED"] } } : { userId }),
          ...(after ? { id: { lt: after } } : {}),
        },
        orderBy: { id: "desc" },
        take: 26,
      });
    });
  }
  async function history(userId: string, caseId: string, staff = false, after?: string) {
    return client.$transaction(async tx => {
      const scope = staff ? await staffAccess(tx, userId) : await requirePortalAccess(tx, userId, "jobs");
      const record = await tx.niceJobsSupportRequest.findFirst({ where: { id: caseId, companyId: scope.companyId, ...(!staff && { userId }) }, select: { id: true, subject: true } });
      if (!record) throw new AccessError("Support request unavailable.");
      const rows = await tx.auditEvent.findMany({ where: { organizationId: scope.divisionId, entityType: "NiceJobsSupportRequest", entityId: caseId, result: "SUCCESS",
        action: { in: ["request", "reassign", "escalate", "resolve"].map(type => "nicejobs.participant." + type) }, ...(after && { id: { lt: after } }) },
        select: { id: true, action: true, createdAt: true, metadata: staff }, orderBy: { id: "desc" }, take: 26 });
      const events = rows.slice(0, 25).map(row => {
        let reason: string | null = null;
        if (staff && row.metadata) {
          try { reason = z.object({ reason: text(3, 500) }).safeParse(JSON.parse(row.metadata)).data?.reason ?? null; } catch { /* Older audit records may omit a reason. */ }
        }
        return { id: row.id, event: row.action.slice("nicejobs.participant.".length), date: row.createdAt, reason };
      });
      return { subject: record.subject, events, next: rows.length > 25 ? events[24].id : null };
    });
  }
  async function routing(userId: string) {
    return client.$transaction(async (tx) => {
      await createBossService(client).authority(userId, tx);
      const scope = await requirePortalAccess(tx, userId, "jobs");
      const rule = await tx.niceJobsPortalSetting.findFirst({
        where: { id: "nice-jobs", companyId: scope.companyId },
        select: { supportAssigneeUserId: true },
      });
      if (!rule?.supportAssigneeUserId) return "";
      return (
        (await tx.user.findUnique({ where: { id: rule.supportAssigneeUserId }, select: { email: true } }))
          ?.email ?? ""
      );
    });
  }
  async function save(userId: string, raw: unknown, languages: string[] = []) {
    const input = accountCommand.parse(raw);
    return client.$transaction(async (tx) => {
      const { companyId, divisionId, ctx } = await requirePortalAccess(tx, userId, "jobs");
      let entityId = userId;
      let entityType = "NiceJobsSupportRequest";
      let auditMetadata: Prisma.InputJsonValue | undefined;
      if (input.type === "route") {
        await createBossService(client).authority(userId, tx);
        const assigned = await reviewerFor(tx, input.reviewerEmail, divisionId);
        const previous = await tx.niceJobsPortalSetting.findUnique({
          where: { id: "nice-jobs" },
          select: { supportAssigneeUserId: true, companyId: true },
        });
        if (previous && previous.companyId !== companyId) throw new AccessError("Settings unavailable.");
        const row = await tx.niceJobsPortalSetting.upsert({
          where: { id: "nice-jobs" },
          create: { id: "nice-jobs", companyId, supportAssigneeUserId: assigned, updatedByUserId: userId },
          update: { supportAssigneeUserId: assigned, updatedByUserId: userId },
        });
        if (row.companyId !== companyId) throw new AccessError("Settings unavailable.");
        auditMetadata = { previousReviewerId: previous?.supportAssigneeUserId ?? null, reviewerId: assigned };
        entityType = "NiceJobsPortalSetting";
        entityId = row.id;
      } else if (input.type === "profile" || input.type === "language") {
        if (input.language && !languages.includes(input.language))
          throw new AccessError("Choose a published recording language.");
        const person = await tx.person.findUniqueOrThrow({
          where: { id: ctx.user!.personId! },
          select: { id: true, metadata: true },
        });
        const changes: Prisma.PersonUpdateInput = {};
        if (input.language) {
          const metadata = JSON.parse(person.metadata ?? "{}");
          if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
            throw new AccessError("Profile requires review.");
          metadata.niceJobsIntroLanguagePreference = input.language;
          changes.metadata = JSON.stringify(metadata);
        }
        if (input.type === "profile") {
          changes.displayName = input.name;
          await tx.user.update({ where: { id: userId }, data: { timezone: input.timezone } });
        }
        await tx.person.update({
          where: { id: person.id },
          data: changes,
        });
        entityType = "Person";
        entityId = person.id;
      } else if (input.type === "request") {
        const unique = { companyId, userId, requestKey: input.key };
        const previous = await tx.niceJobsSupportRequest.findUnique({
          where: { companyId_userId_requestKey: unique },
        });
        if (previous) {
          if (previous.subject !== input.subject || previous.message !== input.message)
            throw new AccessError("This submission reference has already been used.");
          return;
        }
        const rule = await tx.niceJobsPortalSetting.findFirst({
          where: { id: "nice-jobs", companyId },
          select: { supportAssigneeUserId: true },
        });
        const record = await tx.niceJobsSupportRequest.create({
          data: {
            ...unique,
            assignedToUserId: rule?.supportAssigneeUserId,
            subject: input.subject,
            message: input.message,
          },
        });
        entityId = record.id;
      } else {
        await ctx.requireAccess("nicejobs.command.read", { organizationId: divisionId });
        await ctx.requireAccess("operations.process", { organizationId: divisionId });
        const current = await tx.niceJobsSupportRequest.findFirst({ where: { id: input.id, companyId, status: { in: ["OPEN", "ESCALATED"] } },
          select: { updatedAt: true, status: true, assignedToUserId: true } });
        if (!current) throw new AccessError("This request is no longer open in your queue.");
        const where = { id: input.id, companyId, status: current.status, updatedAt: current.updatedAt };
        let change: Prisma.NiceJobsSupportRequestUpdateManyMutationInput;
        if (input.type === "resolve") {
          change = { status: "RESOLVED", response: input.response };
          auditMetadata = { from: current.status, to: "RESOLVED" };
        } else {
          if (input.expectedAt !== current.updatedAt.toISOString()) throw new AccessError("This request changed. Refresh the queue.");
          if (input.type === "escalate") {
            if (current.status !== "OPEN") throw new AccessError("This request has already been escalated.");
            change = { status: "ESCALATED" };
            auditMetadata = { from: current.status, to: "ESCALATED", reason: input.reason };
          } else {
            const reviewerId = await reviewerFor(tx, input.reviewerEmail, divisionId);
            if (reviewerId === current.assignedToUserId) return;
            change = { assignedToUserId: reviewerId };
            auditMetadata = { previousReviewerId: current.assignedToUserId, reviewerId, reason: input.reason };
          }
        }
        if (!(await tx.niceJobsSupportRequest.updateMany({ where, data: change })).count) throw new AccessError("This request changed. Refresh the queue.");
        entityId = input.id;
      }
      await tx.auditEvent.create({
        data: buildAuditEventData({
          actorUserId: userId,
          actorPersonId: ctx.user!.personId,
          organizationId: divisionId,
          entityId,
          entityType,
          action: "nicejobs.participant." + input.type,
          result: "SUCCESS",
          metadata: auditMetadata,
        }),
      });
    });
  }
  return { list, save, routing, history };
}
export const participantAccount = participantAccounts();
