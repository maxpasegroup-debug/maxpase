import type { Prisma } from "@prisma/client";
import { activeMembershipWhere } from "@server/services/authorization/business-scope";
import { enableActivatedApplicantWorkspace } from "./applicant-workspace-access";
import { enableParticipantWorkAccess } from "./participant-work-access";
import { readLevelEligibility, type LevelRule } from "./level-eligibility";
import { opportunityProfile } from "./opportunity-configuration";
import { defaultLevelJobs } from "./level-small-jobs";
import { NiceJobsError } from "./input";

const include = { profile: { select: { personId: true, companyId: true } } } satisfies Prisma.NiceJobsAssignmentInclude;

export function allowsAdditionalAssignment(code: string, previous: string, rule: LevelRule | undefined | null) {
  return code === "JOB-DCM" && previous === "JOB-001" && rule?.sourceCode === previous;
}

async function assignLevelJobs(db: Prisma.TransactionClient, assignmentId: string, input: {
  templateCode: string; configuration: string | null; divisionId: string; candidateId: string;
  actor: { personId: string }; now: Date;
}, applicationId?: string) {
  const jobs = opportunityProfile(input.configuration)?.smallJobs ?? defaultLevelJobs(input.templateCode);
  if (!jobs.length) return;
  await db.task.createMany({ data: jobs.map((job, index) => ({
    organizationId: input.divisionId, niceJobsAssignmentId: assignmentId,
    assigneePersonId: input.candidateId, creatorPersonId: input.actor.personId,
    title: job.title, description: job.description, isLevelTraining: true, evidenceRequired: job.evidenceRequired ?? false, status: "TODO" as const, priority: "NORMAL",
    startDate: input.now, dueDate: new Date(input.now.getTime() + job.dueInDays * 86400000),
    metadata: JSON.stringify({ kind: "NICEJOBS_SMALL_JOB", templateCode: input.templateCode, applicationId, sequence: index + 1 }),
  })) });
}

// Create the level’s practical training jobs in the same transaction as offer acceptance.
export async function provisionOfferAssignment(db: Prisma.TransactionClient, input: {
  companyId: string; productId: string; candidateId: string; divisionId: string;
  versionId: string; templateCode: string; configuration: string | null;
  applicationId: string; managerUserId?: string | null;
  actor: { userId: string; personId: string }; now: Date;
}) {
  const existing = await db.niceJobsAssignment.findFirst({
    where: { profile: { personId: input.candidateId, companyId: input.companyId }, versionId: input.versionId, status: { not: "ENDED" } },
    include,
  });
  if (existing) return { assignment: existing, created: false };
  const membership = await db.membership.findFirst({ where: {
    ...activeMembershipWhere(input.now), personId: input.candidateId, organizationId: input.divisionId,
    projectId: null, scope: "ORGANIZATION", scopeKey: "organization",
  }, select: { id: true } });
  if (!membership) throw new NiceJobsError("An active participant membership is required before job assignment");
  let managerId: string | null = null;
  if (input.managerUserId) {
    const manager = await db.user.findFirst({ where: { id: input.managerUserId, status: "ACTIVE", person: { status: "ACTIVE" } }, select: { personId: true } });
    if (manager?.personId && manager.personId !== input.candidateId) managerId = manager.personId;
  }
  await db.person.update({ where: { id: input.candidateId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
  const profile = await db.niceJobsWorkerProfile.upsert({ where: { companyId_personId: { companyId: input.companyId, personId: input.candidateId } }, update: {}, create: { companyId: input.companyId, personId: input.candidateId } });
  const openAssignments = await db.niceJobsAssignment.findMany({
    where: { profile: { personId: input.candidateId }, status: { not: "ENDED" } },
    select: { id: true, status: true, lifecycle: true, activatedAt: true, startDate: true, endDate: true,
      profile: { select: { companyId: true } }, version: { select: { template: { select: { code: true } } } } },
    take: 2,
  });
  if (openAssignments.length) {
    const prerequisite = opportunityProfile(input.configuration)?.journey?.prerequisite;
    const previous = openAssignments[0];
    if (openAssignments.length !== 1 || previous.profile.companyId !== input.companyId ||
        !allowsAdditionalAssignment(input.templateCode, previous.version.template.code, prerequisite)) {
      throw new NiceJobsError("An open assignment needs reconciliation before this role can be activated.");
    }
    const active = previous.status === "ACTIVE" && previous.lifecycle === "ACTIVE" && !!previous.activatedAt &&
      !!previous.startDate && previous.startDate <= input.now && (!previous.endDate || previous.endDate > input.now);
    if (!active) throw new NiceJobsError("The previous assignment must be active before this role can be activated.");
    const eligibility = await readLevelEligibility(db, { companyId: input.companyId, productId: input.productId, personId: input.candidateId }, prerequisite!);
    if (!eligibility.eligible) throw new NiceJobsError("The participant has not met the published unlock requirements.");
  }
  const assignment = await db.niceJobsAssignment.create({ data: {
    profileId: profile.id, versionId: input.versionId, divisionId: input.divisionId, managerId,
    status: "ACTIVE", lifecycle: "ACTIVE", startDate: input.now,
    activatedAt: input.now, activatedByUserId: input.actor.userId,
  }, include });
  await enableActivatedApplicantWorkspace(db, input.actor, assignment, input.now);
  await enableParticipantWorkAccess(db, input.actor, { id: assignment.id, divisionId: assignment.divisionId, membershipId: membership.id });
  await assignLevelJobs(db, assignment.id, input, input.applicationId);
  return { assignment, created: true };
}

// Creates the readiness-backed worker assignment for an approved enrollment. The readiness
// decision is the independent human approval; activation no longer waits for a second click.
export async function provisionReadinessAssignment(db: Prisma.TransactionClient, input: {
  companyId: string; productId: string; candidateId: string; divisionId: string;
  versionId: string; templateCode: string; configuration: string | null;
  onboardingId: string; readinessReviewId: string; managerUserId?: string | null;
  actor: { userId: string; personId: string }; now: Date;
}) {
  const existing = await db.niceJobsAssignment.findUnique({ where: { onboardingId: input.onboardingId }, include });
  if (existing) return { assignment: existing, created: false };
  const membership = await db.membership.findFirst({ where: {
    ...activeMembershipWhere(input.now), personId: input.candidateId, organizationId: input.divisionId,
    projectId: null, scope: "ORGANIZATION", scopeKey: "organization",
  }, select: { id: true } });
  if (!membership) throw new NiceJobsError("An active participant membership is required before job assignment");
  let managerId: string | null = null;
  if (input.managerUserId) {
    const manager = await db.user.findFirst({ where: { id: input.managerUserId, status: "ACTIVE", person: { status: "ACTIVE" } }, select: { personId: true } });
    if (manager?.personId && manager.personId !== input.candidateId) managerId = manager.personId;
  }
  await db.person.update({ where: { id: input.candidateId }, data: { writeSequence: { increment: 1 } }, select: { id: true } });
  const profile = await db.niceJobsWorkerProfile.upsert({ where: { companyId_personId: { companyId: input.companyId, personId: input.candidateId } }, update: {}, create: { companyId: input.companyId, personId: input.candidateId } });
  const openAssignments = await db.niceJobsAssignment.findMany({
    where: { profile: { personId: input.candidateId }, status: { not: "ENDED" } },
    select: { id: true, status: true, lifecycle: true, activatedAt: true, onboardingId: true, readinessReviewId: true, startDate: true, endDate: true,
      profile: { select: { companyId: true } }, version: { select: { template: { select: { code: true } } } } },
    take: 2,
  });
  if (openAssignments.length) {
    const prerequisite = opportunityProfile(input.configuration)?.journey?.prerequisite;
    const previous = openAssignments[0];
    if (openAssignments.length !== 1 || previous.profile.companyId !== input.companyId ||
        !allowsAdditionalAssignment(input.templateCode, previous.version.template.code, prerequisite)) {
      throw new NiceJobsError("An open assignment needs reconciliation before this role can be activated.");
    }
    const active = previous.status === "ACTIVE" && previous.lifecycle === "ACTIVE" && !!previous.activatedAt &&
      !!previous.onboardingId && !!previous.readinessReviewId && !!previous.startDate && previous.startDate <= input.now &&
      (!previous.endDate || previous.endDate > input.now);
    if (!active) throw new NiceJobsError("The previous assignment must be active before this role can be activated.");
    const eligibility = await readLevelEligibility(db, { companyId: input.companyId, productId: input.productId, personId: input.candidateId }, prerequisite!);
    if (!eligibility.eligible) throw new NiceJobsError("The participant has not met the published unlock requirements.");
  }
  const assignment = await db.niceJobsAssignment.create({ data: {
    profileId: profile.id, versionId: input.versionId, divisionId: input.divisionId, managerId,
    status: "ACTIVE", lifecycle: "ACTIVE", startDate: input.now,
    onboardingId: input.onboardingId, readinessReviewId: input.readinessReviewId,
    activatedAt: input.now, activatedByUserId: input.actor.userId,
  }, include });
  await enableActivatedApplicantWorkspace(db, input.actor, assignment, input.now);
  await enableParticipantWorkAccess(db, input.actor, { id: assignment.id, divisionId: assignment.divisionId, membershipId: membership.id });
  await assignLevelJobs(db, assignment.id, input);
  return { assignment, created: true };
}
