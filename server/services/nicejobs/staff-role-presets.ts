import type { Prisma } from "@prisma/client";

const presets = [
  { key: "nicejobs-reporting-reader", name: "Reporting and audit reader",
    description: "Read Career Hub audit records, participant directories, workforce reports and performance measures.",
    permissions: ["audit.read", "person.read", "nicejobs.command.read", "nicejobs.workspace.read", "nicejobs.performance.read", "nicejobs.report.read"] },
  { key: "nicejobs-training-reviewer", name: "Training reviewer",
    description: "Read training enrollments and review assigned on-the-job training evidence.",
    permissions: ["nicejobs.onboarding.read", "nicejobs.ojt.review"] },
  { key: "nicejobs-support-operator", name: "Participant support and operations",
    description: "Process authorized operational work and manage participant support cases in Career Hub.",
    permissions: ["operations.process"] },
];

export async function ensureNiceJobsStaffRoles(db: Prisma.TransactionClient, divisionId: string) {
  const division = await db.organization.findFirst({ where: { id: divisionId, type: "DIVISION", slug: "aira-career-hub",
    parent: { type: "COMPANY", slug: "aira-skill-city" } }, select: { id: true } });
  if (!division) throw new Error("Career Hub is required for NICEJOBS staff roles.");
  for (const preset of presets) {
    const create = { organizationId: division.id, key: preset.key, name: preset.name, description: preset.description, principalType: "HUMAN",
      permissions: { create: preset.permissions.map(key => ({ permission: { connect: { key } } })) } };
    await db.role.upsert({ where: { organizationId_key: { organizationId: division.id, key: preset.key } }, create, update: {} });
  }
}
