import type { Prisma } from "@prisma/client";
import { confirmsRegistryField } from "./registry-audit";
import { airaDivisions } from "./company-structure";
export async function seedAiraCompany(db: Prisma.TransactionClient) {
  const groupOrg = await db.organization.upsert({
    where: { slug: "maxpase-group" },
    update: {},
    create: {
      type: "GROUP",
      name: "MAXPASE GROUP",
      slug: "maxpase-group",
      description: "Parent business ecosystem for MAXPASE OS.",
      group: {
        create: {
          name: "MAXPASE GROUP",
          description: "Group-level root for MAXPASE OS."
        }
      }
    },
    include: { group: true }
  });

  if (!groupOrg.group) {
    throw new Error("MAXPASE group profile was not created.");
  }

  return db.organization.upsert({
    where: { slug: "aira-skill-city" },
    update: {},
    create: {
      type: "COMPANY",
      name: "AIRA SKILL CITY PRIVATE LIMITED",
      slug: "aira-skill-city",
      parentId: groupOrg.id,
      metadata: JSON.stringify({ developmentSeed: true }),
      company: { create: {
        groupId: groupOrg.group.id,
        legalName: "AIRA SKILL CITY PRIVATE LIMITED",
        displayName: "AIRA Skill City",
        metadata: JSON.stringify({ developmentSeed: true, legalInformationVerified: false })
      } }
    }
  });
}

export async function seedAiraStructure(db: Prisma.TransactionClient, companyId: string) {
  const profile = await db.companyProfile.findUnique({ where: { organizationId: companyId }, select: { id: true, description: true } });
  if (profile && profile.description === null && !await confirmsRegistryField(db, "company", companyId, profile.id, "description", null)) {
    await db.companyProfile.updateMany({ where: { id: profile.id, description: null }, data: { description: "Company operating environment with AIRA Startup Skool, AIRA Labs, AIRA Skill Studio and AIRA Career Hub inside MAXPASE GROUP." } });
  }
  const nodes = [];
  for (const division of airaDivisions) {
    const node = await seedAiraDivision(db, companyId, division);
    if (node.name !== division.name) {
      if (division.slug !== "aira-startup-school" || node.name !== "AIRA Startup School") throw new Error("Canonical AIRA structure conflicts with existing data");
      const renamed = await db.organization.update({ where: { id: node.id }, data: { name: division.name } });
      await db.auditEvent.create({ data: { organizationId: companyId, action: "aira.division_name_corrected", entityType: "Organization", entityId: node.id, result: "SUCCESS", metadata: JSON.stringify({ previousName: node.name, nextName: division.name, source: "OWNER_CONFIRMED", stableSlug: division.slug }) } });
      nodes.push(renamed);
    } else nodes.push(node);
  }
  const career = nodes.find(n => n.slug === "aira-career-hub")!;
  await seedNiceJobsProduct(db, companyId, career.id);
  return nodes;
}

export async function seedNiceJobsProduct(db: Prisma.TransactionClient, companyId: string, careerId: string) {
  const nice = await db.product.upsert({ where: { organizationId_slug: { organizationId: companyId, slug: "nice-jobs" } }, update: {}, create: { organizationId: companyId, divisionId: careerId, name: "Nice Jobs", slug: "nice-jobs", type: "PLATFORM", lifecycle: "CONCEPT", metadata: JSON.stringify({ developmentSeed: true, operationalStatusVerified: false }) } });
  if (nice.name !== "Nice Jobs" || nice.divisionId !== careerId) throw new Error("Nice Jobs must remain under AIRA Career Hub");
}

export async function seedAiraDivision(db: Prisma.TransactionClient, companyId: string, division: typeof airaDivisions[number]) {
  const node = await db.organization.upsert({ where: { slug: division.slug }, update: {}, create: { ...division, type: "DIVISION", parentId: companyId, metadata: JSON.stringify({ developmentSeed: true, canonicalStructure: true }) } });
  if (node.parentId !== companyId || node.type !== "DIVISION") throw new Error("Canonical AIRA structure conflicts with existing data");
  return node;
}
