import { levelRequirementLabel } from "@client/lib/job-level-requirement";
import type { Prisma } from "@prisma/client";
import { NiceJobsError } from "./input";
import { storedConfiguration } from "./programme-checklist";
import { publicPostingRole } from "./admin-posting";

type PostingVersion = { id: string; templateId: string; configuration: string | null };
const released = ["WITHDRAWN", "REJECTED", "CLOSED", "OFFER_DECLINED"];

export async function postingVacancies(db: Prisma.TransactionClient, version: PostingVersion,
  roles = storedConfiguration(version.configuration)?.posting?.roles) {
  if (!roles) return undefined;
  const counts = await db.niceJobsApplication.groupBy({
    by: ["postingRoleId"], _count: true,
    where: { postingRoleId: { in: roles.map(role => role.id) }, area: { version: { templateId: version.templateId } },
      submittedAt: { not: null }, status: { notIn: released } }
  });
  const filled = new Map(counts.map(row => [row.postingRoleId, row._count]));
  return roles.map(role => ({ ...publicPostingRole(role), remaining: Math.max(0, (role.slots ?? 0) - (filled.get(role.id) ?? 0)) }));
}

export async function requirePostingVacancy(db: Prisma.TransactionClient, version: PostingVersion, candidateId: string, roleId: string | null | undefined, completedLevels: () => Promise<number>) {
  const roles = storedConfiguration(version.configuration)?.posting?.roles;
  if (!roles) {
    if (roleId) throw new NiceJobsError("This job is unavailable in this posting.");
    return;
  }
  // Serialize final-slot submissions with each other and with publication of a new version.
  const current = await db.$queryRaw<{id: string}[]>`SELECT id FROM "NiceJobsTemplate"
    WHERE id = ${version.templateId} AND "publishedVersionId" = ${version.id} AND status = 'PUBLISHED' FOR UPDATE`;
  if (!current.length) throw new NiceJobsError("This posting has changed. Open the current jobs to apply.");
  const availability = await postingVacancies(db, version, roles);
  const role = availability?.find(item => item.id === roleId);
  if (!role) throw new NiceJobsError("Choose a job from this posting.");
  if (role.remaining === 0) throw new NiceJobsError("All vacancy slots for this job are filled. Choose another job.");
  if (role.minimumCompletedLevels && await completedLevels() < role.minimumCompletedLevels)
    throw new NiceJobsError(levelRequirementLabel(role.minimumCompletedLevels) + ". Open My Journey to check your progress.");
  const existing = await db.niceJobsApplication.findFirst({ where: { candidateId, postingRoleId: role.id,
    area: { version: { templateId: version.templateId } }, submittedAt: { not: null }, status: { notIn: released } }, select: { id: true } });
  if (existing) throw new NiceJobsError("You already have a submitted application for this job.");
}
