import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { createEmployeeService } from "./employee";
import { managementDivisionIds } from "./management-scope";
import { NiceJobsError } from "./input";

export const vacancyPermissions = ["nicejobs.job.read", "program.read", "nicejobs.job.publish"] as const;
const countField = z.string().regex(/^\d*$/).transform(value => value === "" ? null : Number(value))
  .pipe(z.number().int().min(0).max(2147483647).nullable());
const input = z.object({ programmeId: z.string().min(1).max(200), divisionId: z.string().min(1).max(200), count: countField, expected: countField }).strict();

export async function updateProgrammeVacancy(userId: string, raw: unknown, client: PrismaClient = prisma) {
  const { programmeId, divisionId, count, expected } = input.parse(raw);
  await client.$transaction(async db => {
    const b = await createEmployeeService(client).internal.boundary(db, userId);
    if (!managementDivisionIds(b.ctx, b.company.id, divisionId, ...vacancyPermissions).length) throw new AccessError("Programme unavailable.");
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM "Program" p JOIN "Organization" d ON d.id = p."organizationId"
      WHERE p.id = ${programmeId} AND p."companyOrganizationId" = ${b.company.id} AND p."organizationId" = ${divisionId}
        AND p.status <> 'ARCHIVED' AND d.status = 'ACTIVE' AND d.type = 'DIVISION' AND d."parentId" = ${b.company.id}
      FOR UPDATE OF p`;
    if (!rows.length) throw new AccessError("Programme unavailable.");
    const previous = (await db.niceJobsProgrammeVacancy.findUnique({ where: { programmeId } }))?.count ?? null;
    if (previous === count) return;
    if (previous !== expected) throw new NiceJobsError("The vacancy count has changed. Reload the programme before saving.");
    if (count === null) await db.niceJobsProgrammeVacancy.delete({ where: { programmeId } });
    else await db.niceJobsProgrammeVacancy.upsert({ where: { programmeId }, create: { programmeId, count }, update: { count } });
    await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: b.personId, organizationId: divisionId,
      action: "nicejobs.programme.vacancies.updated", entityType: "Program", entityId: programmeId, result: "SUCCESS", metadata: { previous, count } }) });
  });
}

export function publicProgrammeVacancies(client: PrismaClient = prisma) {
  return client.niceJobsProgrammeVacancy.findMany({
    where: { programme: { status: "ACTIVE", company: { slug: "aira-skill-city", type: "COMPANY", status: "ACTIVE", company: { status: "ACTIVE" } },
      division: { type: "DIVISION", status: "ACTIVE", parent: { slug: "aira-skill-city" } } } },
    select: { count: true, programme: { select: { id: true, name: true } } },
    orderBy: [{ programme: { name: "asc" } }, { programmeId: "asc" }],
  });
}
