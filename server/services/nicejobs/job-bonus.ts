import type { Prisma } from "@prisma/client";
import { storedConfiguration } from "./programme-checklist";

export async function assignmentPostingRole(db: Prisma.TransactionClient, assignmentId: string) {
  const assignment = await db.niceJobsAssignment.findUniqueOrThrow({ where: { id: assignmentId }, select: {
    versionId: true, divisionId: true, profile: { select: { personId: true, companyId: true } },
    version: { select: { publishedAt: true, configuration: true } }, onboarding: { select: { applicationId: true } },
  } });
  const roles = storedConfiguration(assignment.version.configuration)?.posting?.roles;
  if (!assignment.version.publishedAt || !roles?.length) return null;
  const applications = await db.niceJobsApplication.findMany({ where: {
    ...(assignment.onboarding && { id: assignment.onboarding.applicationId }),
    candidateId: assignment.profile.personId, companyId: assignment.profile.companyId, versionId: assignment.versionId,
    divisionId: assignment.divisionId, status: "OFFER_ACCEPTED", offers: { some: { status: "ACCEPTED", acceptedAt: { not: null } } },
  }, select: { postingRoleId: true }, take: 2 });
  if (applications.length > 1 || (assignment.onboarding && !applications.length)) return null;
  const roleId = applications[0]?.postingRoleId;
  const role = roleId ? roles.find(row => row.id === roleId) : roles.length === 1 ? roles[0] : undefined;
  return role ? { role, versionId: assignment.versionId, divisionId: assignment.divisionId } : null;
}

export async function assignmentJobBonus(db: Prisma.TransactionClient, assignmentId: string) {
  const assignment = await assignmentPostingRole(db, assignmentId);
  const role = assignment?.role;
  return assignment && role?.bonus ? { ...role.bonus, title: role.title, versionId: assignment.versionId, divisionId: assignment.divisionId } : null;
}
