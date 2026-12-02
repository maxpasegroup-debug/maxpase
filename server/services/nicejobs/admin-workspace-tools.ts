import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { AccessError } from "@server/services/authorization/engine";
import { createOperationsService } from "@server/services/domain/operations-service";
import { sortedResultPage } from "@server/services/domain/query-bounds";
import { resolveResource } from "@server/services/domain/operations-scope";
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

  async function notifications(userId: string, raw: unknown) {
    const q = inboxInput.parse(raw);
    const b = await employee.boundary(client, userId);
    const ids = managementDivisionIds(b.ctx, b.company.id, q.divisionId, "nicejobs.command.read", "notification.read");
    if (q.companyId && q.companyId !== b.company.id || !ids.length) throw new AccessError("Admin inbox unavailable");
    // The domain service checks the recipient, expiry and access to each underlying resource.
    const rows = await createOperationsService(client).list(userId, "notifications", { organizationId: q.divisionId, read: q.read });
    const visible = z.array(z.object({ id: z.string(), title: z.string(), message: z.string(), createdAt: z.date(), readAt: z.date().nullable() }))
      .parse(rows.filter(row => ids.includes(String(row.organizationId))));
    return sortedResultPage(visible, "newest", { after: q.cursor, limit: 25 });
  }
  return { search, notifications };
}

export const adminWorkspaceTools = createAdminWorkspaceTools();
