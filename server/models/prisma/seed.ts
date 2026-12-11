import { prisma } from "@server/models/db";
import { seedAiraCompany, seedAiraStructure } from "@server/services/domain/aira-seed";
import { ensureNiceJobsStaffRoles } from "@server/services/nicejobs/staff-role-presets";
import { workforcePermissions } from "@server/services/authorization/registry";
import { bundledIntroductions, bundledAudioId, bundledPublication, bundledVideoId } from "@server/services/nicejobs/bundled-introductions";

async function main() {
  const aira = await seedAiraCompany(prisma);
  const nodes = await prisma.$transaction(db => seedAiraStructure(db, aira.id));
  await prisma.brand.upsert({
    where: { organizationId_slug: { organizationId: aira.id, slug: "nice-jobs" } }, update: {},
    create: { name: "NICEJOBS", slug: "nice-jobs", organizationId: aira.id, parentBrandId: null }
  });
  await prisma.brand.upsert({
    where: { organizationId_slug: { organizationId: aira.id, slug: "aira-labs" } }, update: {},
    create: { name: "AIRA Labs", slug: "aira-labs", organizationId: aira.id }
  });
  for (const intro of bundledIntroductions) {
    const { languageCode, revision } = intro;
    const publication = bundledPublication(intro);
    await prisma.niceJobsPortalIntroduction.upsert({
      where: { companyId_languageCode: { companyId: aira.id, languageCode } },
      update: {},
      create: { companyId: aira.id, ...publication, publishedAt: new Date() }
    });
    if (revision === 2) {
      const previousFiles = [bundledAudioId(languageCode, 1)];
      if (languageCode === "en") previousFiles.push(bundledVideoId);
      await prisma.niceJobsPortalIntroduction.updateMany({
        where: { companyId: aira.id, languageCode, publishedMediaFileId: { in: previousFiles } },
        data: { publishedMediaFileId: publication.publishedMediaFileId, publishedMediaType: publication.publishedMediaType,
          publishedDurationSeconds: publication.publishedDurationSeconds, publishedThumbnailFileId: publication.publishedThumbnailFileId }
      });
    }
  }
  for (const definition of workforcePermissions) {
    await prisma.permission.upsert({ where: { key: definition.key }, update: {}, create: definition });
  }
  const career = nodes.find(node => node.slug === "aira-career-hub")!;
  await prisma.$transaction(db => ensureNiceJobsStaffRoles(db, career.id));
}
main().finally(() => prisma.$disconnect());
