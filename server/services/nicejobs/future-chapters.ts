import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { journeyJobKey } from "@client/lib/journey-job-placement";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";
import { storedConfiguration } from "./programme-checklist";
import { defaultLevelJobs, journeyPublicationInput, readJourneyPublication } from "./journey-publication";

export { defaultChapters, defaultLevelJobs, defaultWelcome, readJourneyPublication, type FutureChapters } from "./journey-publication";

export function createFutureChapters(client: PrismaClient = prisma) {
  const employee = createEmployeeService(client).internal;
  type Boundary = Awaited<ReturnType<typeof employee.boundary>>;
  async function jobChoices(db: Prisma.TransactionClient, b: Boundary, codes?: string[]) {
    const versions = await db.niceJobsVersion.findMany({
      where: { status: "PUBLISHED", publishedAt: { not: null }, engagement: { notIn: ["INDEPENDENT_PARTNER", "NOT_CONFIRMED"] }, publishedFor: { is: { companyId: b.company.id, productId: b.product.id, status: "PUBLISHED", visibility: "PUBLIC",
        ...(codes && { code: { in: codes.map(key => key.split("/")[0]) } }) } }, areas: { some: {}, every: { divisionId: { in: b.ctx.organizationIds("nicejobs.job.read") }, division: { status: "ACTIVE" } } } },
      select: { title: true, id: true, configuration: true, template: { select: { code: true } } },
      orderBy: [{ template: { createdAt: "asc" } }, { template: { code: "asc" } }],
    });
    return versions.flatMap(version => {
      const { id, title, template } = version;
      const roles = storedConfiguration(version.configuration ?? null)?.posting?.roles;
      return roles?.length ? roles.map(role => ({ id, title: role.title, key: journeyJobKey(template.code, role.id), template }))
        : [{ id, title, key: template.code, template }];
    });
  }
  async function read(userId: string, forEditor = false) {
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const scope = { organizationId: b.product.division!.id };
      await b.ctx.requireAccess("organization.read", scope);
      const row = await db.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: b.company.id }, select: { futureChapters: true, updatedAt: true } });
      const canPublish = (await b.ctx.decide("nicejobs.job.publish", scope)).allowed;
      const publication = readJourneyPublication(row?.futureChapters);
      return { ...publication, expected: row?.updatedAt.toISOString() ?? null, canPublish,
        jobChoices: forEditor ? await jobChoices(db, b) : undefined };
    });
  }
  async function publish(userId: string, raw: unknown) {
    const data = journeyPublicationInput.parse(raw);
    return client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      await b.ctx.requireAccess("nicejobs.job.publish", { organizationId: b.product.division!.id });
      const scope = { id: "nice-jobs", companyId: b.company.id };
      const previous = await db.niceJobsPortalSetting.findUnique({ where: { id: scope.id } });
      if (previous && previous.companyId !== scope.companyId) throw new AccessError("Portal unavailable");
      if ((previous?.updatedAt.toISOString() ?? null) !== data.expected) throw new NiceJobsError("Portal settings changed. Reload before publishing.");
      const old = readJourneyPublication(previous?.futureChapters);
      const lessonDays = new Map(Object.entries(old.lessonDays ?? {}));
      if (data.jobOrder) {
        const choices = await jobChoices(db, b);
        const visible = new Set(choices.map(job => job.key));
        if (new Set(data.jobOrder).size !== visible.size || data.jobOrder.length !== visible.size || data.jobOrder.some(key => !visible.has(key)))
          throw new NiceJobsError("The published jobs changed. Reload the level list before saving.");
        if (data.limits) {
          if (data.limits.length !== data.jobOrder.length) throw new NiceJobsError("Check the time limit for each level.");
          for (const [index, key] of data.jobOrder.entries()) {
            const limit = data.limits[index];
            if (limit) lessonDays.set(key, limit);
            else lessonDays.delete(key);
          }
        }
        // A publisher with limited business-area access can rearrange only the jobs they see.
        const saved = old.levelJobs ?? defaultLevelJobs;
        let index = 0;
        const merged = saved.flatMap(key => {
          if (!key) return [];
          return visible.has(key) || choices.some(job => job.template.code === key) ? [data.jobOrder![index++]] : [key];
        });
        data.levelJobs = [...merged, ...data.jobOrder.slice(index)];
      }
      if (data.levelJobs && !data.jobOrder) {
        const selected = data.levelJobs.filter((code): code is string => code !== null);
        if (new Set(selected).size !== selected.length) throw new NiceJobsError("Choose a different job for each level.");
        const previousJobs = old.levelJobs ?? defaultLevelJobs;
        const changed = data.levelJobs.filter((code, i): code is string => code !== null && code !== previousJobs[i]);
        if (changed.length) {
          const available = await jobChoices(db, b, changed);
          if (changed.some(key => !available.some(choice => choice.key === key)))
            throw new NiceJobsError("One of the selected jobs is unavailable. Choose a published job in your business area.");
        }
        if (selected.some(key => key.includes("/") && selected.includes(key.split("/")[0])))
          throw new NiceJobsError("Choose individual jobs for this company posting.");
      }
      const keepLegacyOrder = !old.levelJobs && data.levelJobs?.every((code, index) => code === defaultLevelJobs[index]);
      const updated = { ...(lessonDays.size && { lessonDays: Object.fromEntries(lessonDays) }), ...(data.jobOrder ? {setupCredit: old.setupCredit ?? !old.levelJobs?.[0]} : old.setupCredit !== undefined ? {setupCredit:old.setupCredit} : {}), welcome: data.welcome ?? old.welcome, chapters: data.chapters ?? old.chapters,
        levelJobs: keepLegacyOrder ? undefined : data.levelJobs ?? old.levelJobs };
      const update = { futureChapters: JSON.stringify(updated.levelJobs || data.welcome || previous?.futureChapters?.startsWith("{") ? updated : updated.chapters), updatedByUserId: userId };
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
