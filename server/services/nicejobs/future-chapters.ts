import { plainText } from "@server/services/security/plain-text";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";

const chapter = z.object({ title: plainText(80,3), description: plainText(240,8) }).strict();
const chapters = z.tuple([chapter, chapter]);
export type FutureChapters = z.infer<typeof chapters>;
export const defaultChapters: FutureChapters = [
  { title: "Mystery Opportunity", description: "The next opportunity will appear here after publication." },
  { title: "Future Opportunity", description: "A later chapter of your journey. Check back for a published opportunity." }
];
export const defaultWelcome = { title: "Welcome to NICEJOBS", description: "Set up your account, complete your application profile and choose a monthly planning target." };
const editorial = z.object({ welcome: chapter, chapters }).strict();
const input = z.object({ expected: z.string().datetime().nullable(), chapters, welcome: chapter.optional() }).strict();

function publication(raw: string | null | undefined) {
  const value: unknown = raw ? JSON.parse(raw) : defaultChapters;
  return Array.isArray(value) ? { welcome: defaultWelcome, chapters: chapters.parse(value) } : editorial.parse(value);
}

export function createFutureChapters(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  async function read(userId: string) {
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const scope = { organizationId: b.product.division!.id };
      await b.ctx.requireAccess("organization.read", scope);
      const row = await db.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: b.company.id }, select: { futureChapters: true, updatedAt: true } });
      return { ...publication(row?.futureChapters), expected: row?.updatedAt.toISOString() ?? null, canPublish: (await b.ctx.decide("nicejobs.job.publish", scope)).allowed };
    });
  }
  async function publish(userId: string, raw: unknown) {
    const data = input.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      await b.ctx.requireAccess("nicejobs.job.publish", { organizationId: b.product.division!.id });
      const scope = { id: "nice-jobs", companyId: b.company.id };
      const previous = await db.niceJobsPortalSetting.findUnique({ where: { id: scope.id } });
      if (previous && previous.companyId !== scope.companyId) throw new AccessError("Portal unavailable");
      if ((previous?.updatedAt.toISOString() ?? null) !== data.expected) throw new NiceJobsError("Portal settings changed. Reload before publishing.");
      const old = publication(previous?.futureChapters);
      const updated = { welcome: data.welcome ?? old.welcome, chapters: data.chapters };
      const update = { futureChapters: JSON.stringify(data.welcome || previous?.futureChapters?.startsWith("{") ? updated : data.chapters), updatedByUserId: userId };
      if (previous) {
        const result = await db.niceJobsPortalSetting.updateMany({where:{...scope,updatedAt:previous.updatedAt},data:update});
        if (result.count !== 1) throw new NiceJobsError("Portal settings changed. Reload before publishing.");
      } else await db.niceJobsPortalSetting.create({data:{...scope,...update}});
      await db.auditEvent.create({ data: buildAuditEventData({actorUserId:userId, organizationId:b.company.id, entityType:"NiceJobsPortalSetting",
        entityId:scope.id, action:"nicejobs.journey.teasers_published", result:"SUCCESS", metadata:{ previous:old, published:updated }}) });
    });
  }
  return { read, publish };
}
export const futureChapters = createFutureChapters();
