import { prisma } from "@server/models/db";
import { seedAiraCompany, seedAiraStructure } from "@server/services/domain/aira-seed";
import { ensureNiceJobsStaffRoles } from "@server/services/nicejobs/staff-role-presets";
import { workforcePermissions } from "@server/services/authorization/registry";
import { bundledIntroductions, bundledAudioId, bundledPublication } from "@server/services/nicejobs/bundled-introductions";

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
    const { languageCode, durationSeconds, revision } = intro;
    await prisma.niceJobsPortalIntroduction.upsert({
      where: { companyId_languageCode: { companyId: aira.id, languageCode } },
      update: {},
      create: { companyId: aira.id, ...bundledPublication(intro), publishedAt: new Date() }
    });
    if (revision === 2) {
      await prisma.niceJobsPortalIntroduction.updateMany({
        where: { companyId: aira.id, languageCode, publishedMediaFileId: { in: languageCode === "en" ? [bundledAudioId(languageCode, 1), bundledAudioId(languageCode, 2)] : [bundledAudioId(languageCode, 1)] } },
        data: { publishedMediaFileId: bundledPublication(intro).publishedMediaFileId, publishedMediaType: bundledPublication(intro).publishedMediaType, publishedDurationSeconds: durationSeconds }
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
