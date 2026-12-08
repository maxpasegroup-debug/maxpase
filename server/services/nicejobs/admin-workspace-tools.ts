import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { setNotificationRead } from "@server/services/domain/operational-events";
import { boundResource, resolveResource, type DB, type Resource } from "@server/services/domain/operations-scope";
import { createEmployeeService } from "./employee";
import { managementDivisionIds } from "./management-scope";

const scope = z.object({ companyId: z.string().max(200).optional(), divisionId: z.string().max(200).optional() });
const searchInput = scope.extend({ search: z.string().trim().max(200).default("") }).strict();
const inboxInput = scope.extend({ read: z.enum(["read", "unread"]).optional(), cursor: z.string().min(1).max(200).optional() }).strict();
type Match = { id: string; kind: string; title: string; description: string; link: Record<string, string> };

export function createAdminWorkspaceTools(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  async function search(userId: string, raw: unknown) {
    const q = searchInput.parse(raw);
    return readTransaction(client, async db => {
      const b = await employee.boundary(db, userId);
      const divisionsFor = (...keys: string[]) => managementDivisionIds(b.ctx, b.company.id, q.divisionId, "nicejobs.command.read", ...keys);
      if (q.companyId && q.companyId !== b.company.id || !divisionsFor().length) throw new AccessError("Admin search unavailable");
      const results: Match[] = [];
      if (!q.search) return results;
      const text = { contains: q.search, mode: "insensitive" } as const;
      const workerIds = divisionsFor("person.read", "nicejobs.workspace.read");
      if (workerIds.length) {
        const workers = await db.niceJobsAssignment.findMany({ where: {
          divisionId: { in: workerIds }, profile: { companyId: b.company.id, personId: { not: b.personId } },
          version: { template: { companyId: b.company.id, productId: b.product.id } },
          OR: [{ id: q.search }, { profile: { person: { displayName: text } } }, { version: { title: text } }],
        }, orderBy: { id: "asc" }, take: 10,
        select: { id: true, divisionId: true, profile: { select: { person: { select: { displayName: true } } } }, version: { select: { title: true } } } });
        for (const row of workers) results.push({ id: row.id, kind: "Workforce", title: row.profile.person.displayName,
          description: row.version.title, link: { view: "worker-detail", assignmentId: row.id, divisionId: row.divisionId } });
      }
      const leadIds = divisionsFor("nicejobs.lead.pool.read");
      if (leadIds.length) {
        const leads = await db.niceJobsLead.findMany({ where: { companyId: b.company.id, divisionId: { in: leadIds },
          workflowInstance: { resourceType: "NICE_JOBS_LEAD" }, OR: [{ id: q.search }, { name: text }] },
          select: { id: true, name: true, divisionId: true }, orderBy: { id: "asc" }, take: 10 });
        for (const row of leads) {
          try { await resolveResource(db, b.ctx, "NICE_JOBS_LEAD", row.id); }
          catch (error) { if (error instanceof AccessError) continue; throw error; }
          results.push({ id: row.id, kind: "Enquiry", title: row.name, description: row.id,
            link: { view: "lead-detail", leadId: row.id, divisionId: row.divisionId, control: "boss" } });
        }
      }
      const admissionIds = divisionsFor("nicejobs.finance.reconcile");
      if (admissionIds.length) {
        const rows = await db.niceJobsAdmission.findMany({ where: {
          companyId: b.company.id, referral: { companyId: b.company.id, assignment: { divisionId: { in: admissionIds },
            profile: { companyId: b.company.id }, version: { template: { companyId: b.company.id, productId: b.product.id } } } },
          OR: [{ id: q.search }, { externalAdmissionId: text }, { externalApplicationId: text }, { eventReference: text }],
        }, select: { id: true, externalAdmissionId: true, status: true, referral: { select: { assignment: { select: { divisionId: true } } } } },
        orderBy: { id: "asc" }, take: 10 });
        for (const row of rows) results.push({ id: row.id, kind: "Admission", title: row.externalAdmissionId,
          description: row.status.replaceAll("_", " "), link: { view: "admissions", search: row.id, divisionId: row.referral.assignment.divisionId } });
      }
      return results;
    });
  }

  async function inboxScope(db: DB, userId: string, q: z.infer<typeof scope>) {
    const b = await employee.boundary(db, userId);
    const ids = managementDivisionIds(b.ctx, b.company.id, q.divisionId, "nicejobs.command.read", "notification.read");
    if (q.companyId && q.companyId !== b.company.id || !ids.length) throw new AccessError("Admin inbox unavailable");
    return { ctx: b.ctx, ids };
  }

  async function inboxRecords(userId: string, q: z.infer<typeof inboxInput>, limit: number) {
    return readTransaction(client, async db => {
      const { ctx, ids } = await inboxScope(db, userId, q);
      const where: Prisma.NotificationWhereInput = { recipientUserId: userId, organizationId: { in: ids },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] };
      const visible = async (notice: Resource) => {
        try { await boundResource(db, ctx, notice, "notification.read"); return true; }
        catch (error) { if (error instanceof AccessError) return false; throw error; }
      };
      let after: { id: string; createdAt: Date } | undefined;
      if (q.cursor) {
        const anchor = await db.notification.findFirst({ where: { ...where, id: q.cursor } });
        if (!anchor || !await visible(anchor)) return [];
        after = anchor;
      }
      if (q.read) where.readAt = q.read === "read" ? { not: null } : null;
      const records: { id: string; title: string; message: string; createdAt: Date; readAt: Date | null }[] = [];
      const batchSize = 32;
      while (records.length < limit) {
        const batch = await db.notification.findMany({ where: { ...where, ...(after && { AND: [{ OR: [
          { createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } },
        ] }] }) }, take: batchSize, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          select: { id: true, title: true, message: true, createdAt: true, readAt: true, organizationId: true, projectId: true, resourceType: true, resourceId: true } });
        for (const notice of batch) {
          if (!await visible(notice)) continue;
          const { id, title, message, createdAt, readAt } = notice;
          records.push({ id, title, message, createdAt, readAt });
          if (records.length === limit) break;
        }
        if (batch.length < batchSize) break;
        after = batch[batch.length - 1];
      }
      return records;
    });
  }

  async function notifications(userId: string, raw: unknown) {
    const rows = await inboxRecords(userId, inboxInput.parse(raw), 26);
    return { records: rows.slice(0, 25), nextCursor: rows.length > 25 ? rows[24].id : null };
  }
  async function hasUnreadNotifications(userId: string, raw: unknown) {
    const first = await inboxRecords(userId, { ...scope.strict().parse(raw), read: "unread" }, 1);
    return first.length > 0;
  }
  async function markNotificationRead(userId: string, raw: unknown, id: string, read: boolean) {
    const q = scope.strict().parse(raw);
    await client.$transaction(async db => {
      const { ctx, ids } = await inboxScope(db, userId, q);
      await setNotificationRead(db, ctx, id, read, ids);
    });
  }
  return { search, notifications, hasUnreadNotifications, markNotificationRead };
}

export const adminWorkspaceTools = createAdminWorkspaceTools();
