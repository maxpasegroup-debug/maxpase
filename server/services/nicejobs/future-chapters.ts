import { plainText } from "@server/services/security/plain-text";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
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
const levelJobs = z.array(z.string().min(1).max(40).nullable()).length(5);
export const defaultLevelJobs = [null, "JOB-001", "JOB-DCM", null, null];
const editorial = z.object({ welcome: chapter, chapters, levelJobs: levelJobs.optional() }).strict();
const input = z.object({ expected: z.string().datetime().nullable(), chapters, welcome: chapter.optional(), levelJobs: levelJobs.optional() }).strict();

export function readJourneyPublication(raw: string | null | undefined) {
  const value: unknown = raw ? JSON.parse(raw) : defaultChapters;
  return Array.isArray(value) ? { welcome: defaultWelcome, chapters: chapters.parse(value), levelJobs: undefined } : editorial.parse(value);
}

export function createFutureChapters(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  type Boundary = Awaited<ReturnType<typeof employee.boundary>>;
  function jobChoices(db: Prisma.TransactionClient, b: Boundary, codes?: string[]) {
    return db.niceJobsVersion.findMany({
      where: { status: "PUBLISHED", publishedFor: { is: { companyId: b.company.id, productId: b.product.id, status: "PUBLISHED", visibility: "PUBLIC",
        ...(codes && { code: { in: codes } }) } }, areas: { some: {}, every: { divisionId: { in: b.ctx.organizationIds("nicejobs.job.read") }, division: { status: "ACTIVE" } } } },
      select: { title: true, id: true, templateId: true, template: { select: { code: true } } },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    });
  }
  async function read(userId: string, forEditor = false) {
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const scope = { organizationId: b.product.division!.id };
      await b.ctx.requireAccess("organization.read", scope);
      const row = await db.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: b.company.id }, select: { futureChapters: true, updatedAt: true } });
      const canPublish = (await b.ctx.decide("nicejobs.job.publish", scope)).allowed;
      return { ...readJourneyPublication(row?.futureChapters), expected: row?.updatedAt.toISOString() ?? null, canPublish,
        jobChoices: forEditor && canPublish ? await jobChoices(db, b) : undefined };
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
      const old = readJourneyPublication(previous?.futureChapters);
      if (data.levelJobs) {
        const selected = data.levelJobs.filter((code): code is string => code !== null);
        if (new Set(selected).size !== selected.length) throw new NiceJobsError("Choose a different job for each level.");
        const previousJobs = old.levelJobs ?? defaultLevelJobs;
        const changed = data.levelJobs.filter((code, i): code is string => code !== null && code !== previousJobs[i]);
        if (changed.length && (await jobChoices(db, b, changed)).length !== changed.length)
          throw new NiceJobsError("One of the selected jobs is unavailable. Choose a published job in your business area.");
      }
      const keepLegacyOrder = !old.levelJobs && data.levelJobs?.every((code, index) => code === defaultLevelJobs[index]);
      const updated = { welcome: data.welcome ?? old.welcome, chapters: data.chapters,
        levelJobs: keepLegacyOrder ? undefined : data.levelJobs ?? old.levelJobs };
      const update = { futureChapters: JSON.stringify(updated.levelJobs || data.welcome || previous?.futureChapters?.startsWith("{") ? updated : data.chapters), updatedByUserId: userId };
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
