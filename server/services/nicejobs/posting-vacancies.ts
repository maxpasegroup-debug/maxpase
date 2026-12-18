import { profileMatchesJob } from "@client/lib/job-offer-matching";
import { journeyProfile } from "./journey-profile";
import { levelRequirementLabel } from "@client/lib/job-level-requirement";
import type { Prisma } from "@prisma/client";
import { NiceJobsError } from "./input";
import { storedConfiguration } from "./programme-checklist";
import { publicPostingRole } from "./admin-posting";

type PostingVersion = { id: string; templateId: string; configuration: string | null };
const released = ["WITHDRAWN", "REJECTED", "CLOSED", "OFFER_DECLINED"];

function submittedRoleApplication(templateId: string, postingRoleId: string): Prisma.NiceJobsApplicationWhereInput {
  return { postingRoleId, area: { version: { templateId } }, status: { notIn: released },
    OR: [{ submittedAt: { not: null } }, { status: { in: ["OFFER", "OFFER_ACCEPTED"] } }] };
}

export async function findPostingApplication(db: Prisma.TransactionClient, version: PostingVersion, candidateId: string,
  companyId: string, selectedRoleId?: string) {
  const roles = storedConfiguration(version.configuration)?.posting?.roles;
  if (selectedRoleId && !roles?.some(role => role.id === selectedRoleId)) return null;
  if (!selectedRoleId && roles && roles.length > 1) return null;
  const postingRoleId = selectedRoleId ?? roles?.[0]?.id ?? null;
  // Drafts belong to one version. A submitted application follows its role across republication.
  return db.niceJobsApplication.findFirst({
    where: { candidateId, companyId, area: { division: { parentId: companyId, status: "ACTIVE" } }, OR: [
      { versionId: version.id, postingRoleId, OR: [{ activeKey: { not: null } }, { status: { notIn: released } }] },
      ...(postingRoleId ? [submittedRoleApplication(version.templateId, postingRoleId)] : []),
    ] },
    orderBy: [{ submittedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }, { id: "desc" }],
    select: { reference: true },
  });
}

export async function postingVacancies(db: Prisma.TransactionClient, version: PostingVersion,
  roles = storedConfiguration(version.configuration)?.posting?.roles, participantId?: string) {
  if (!roles) return undefined;
  const where: Prisma.NiceJobsApplicationWhereInput = {
      postingRoleId: { in: roles.map(role => role.id) }, area: { version: { templateId: version.templateId } },
      status: { notIn: released }, OR: [
        { submittedAt: { not: null } },
        { status: "OFFER_ACCEPTED", offers: { some: { status: "ACCEPTED" } } },
        { status: "OFFER", offers: { some: { status: { in: ["ISSUED", "VIEWED"] }, expiresAt: { gt: new Date() } } } },
      ]
  };
  const counts = await db.niceJobsApplication.groupBy({ by: ["postingRoleId"], _count: true, where });
  const filled = new Map(counts.map(row => [row.postingRoleId, row._count]));
  // The participant's own application or issued offer can occupy the last vacancy.
  const held = participantId && counts.length ? await db.niceJobsApplication.findMany({
    where: { ...where, candidateId: participantId }, select: { postingRoleId: true },
  }) : [];
  return roles.map(role => ({ ...publicPostingRole(role), remaining: Math.max(0, (role.slots ?? 0) - (filled.get(role.id) ?? 0)),
    ...(held.some(row => row.postingRoleId === role.id) && { reservedForParticipant: true }) }));
}

export async function lockPublishedPosting(db: Prisma.TransactionClient, version: PostingVersion) {
  const rows = await db.$queryRaw<{id: string}[]>`SELECT id FROM "NiceJobsTemplate"
    WHERE id = ${version.templateId} AND "publishedVersionId" = ${version.id} AND status = 'PUBLISHED' AND visibility = 'PUBLIC' FOR UPDATE`;
  return rows.length > 0;
}

export async function requirePostingVacancy(db: Prisma.TransactionClient, version: PostingVersion, candidateId: string, roleId: string | null | undefined, completedLevels: () => Promise<number>) {
  const posting = storedConfiguration(version.configuration)?.posting;
  const roles = posting?.roles;
  if (!roles) {
    if (roleId) throw new NiceJobsError("This job is unavailable in this posting.");
    return;
  }
  // Serialize final-slot submissions with each other and with publication of a new version.
  if (!await lockPublishedPosting(db, version)) throw new NiceJobsError("This posting has changed. Open the current jobs to apply.");
  const availability = await postingVacancies(db, version, roles);
  const role = availability?.find(item => item.id === roleId);
  if (!role) throw new NiceJobsError("Choose a job from this posting.");
  if (role.remaining === 0) throw new NiceJobsError("All vacancy slots for this job are filled. Choose another job.");
  if (role.minimumCompletedLevels && await completedLevels() < role.minimumCompletedLevels)
    throw new NiceJobsError(levelRequirementLabel(role.minimumCompletedLevels) + ". Open My Journey to check your progress.");
  if (posting.matching) {
    const person = await db.person.findUnique({ where: { id: candidateId }, select: { metadata: true } });
    const profile = journeyProfile(person?.metadata ?? null).applicant;
    if (!profile || !profileMatchesJob(posting.matching, profile))
      throw new NiceJobsError("Your participant profile must meet the published qualifications for this job.");
  }
  const existing = await db.niceJobsApplication.findFirst({ where: { candidateId, ...submittedRoleApplication(version.templateId, role.id) }, select: { id: true } });
  if (existing) throw new NiceJobsError("You already have a submitted application for this job.");
}
