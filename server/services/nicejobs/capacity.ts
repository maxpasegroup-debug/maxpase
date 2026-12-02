import { qualifyingAdmissions } from "./qualifying-admissions";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { OpportunityConfiguration } from "./opportunity-configuration";
import { opportunityProfile } from "./opportunity-configuration";

export async function opportunityCapacity(db: Prisma.TransactionClient | PrismaClient, companyId: string, versionId: string, profile: OpportunityConfiguration | null) {
  const rule = profile?.capacity;
  if (!rule) return null;
  const programme = profile?.programme ? await db.program.findFirst({ where: { id: profile.programme.id, companyOrganizationId: companyId }, select: { capacity: true } }) : null;
  const programmeVersions = profile?.programme ? await db.niceJobsVersion.findMany({ where: { template: { companyId } }, select: { id: true, configuration: true }, take: 501 }) : [];
  const programmeCoverageComplete = programmeVersions.length <= 500;
  const programmeVersionIds = programmeVersions.filter(v => opportunityProfile(v.configuration)?.programme?.id === profile?.programme?.id).map(v => v.id);
  const confirmedAdmissions = await qualifyingAdmissions(db, { companyId, referral: { versionId } });
  const applications = await db.niceJobsApplication.findMany({ where: { companyId, versionId, status: { notIn: ["CLOSED", "REJECTED", "WITHDRAWN", "OFFER_DECLINED"] } }, select: { candidateId: true } });
  const assignments = await db.niceJobsAssignment.findMany({ where: { versionId, status: { not: "ENDED" }, profile: { companyId } }, select: { profile: { select: { personId: true } } } });
  const participants = new Set([...applications.map(a => a.candidateId), ...assignments.map(a => a.profile.personId)]).size;
  const pending = await db.niceJobsApplication.count({ where: { companyId, versionId, status: { in: ["DRAFT", "ORIENTATION_INVITED", "SUBMITTED", "IN_REVIEW", "SHORTLISTED", "INTERVIEW", "MANAGEMENT_REVIEW"] } } });
  const programmeAdmissions = programme?.capacity && programmeVersionIds.length && programmeCoverageComplete
    ? await qualifyingAdmissions(db, { companyId, referral: { versionId: { in: programmeVersionIds } } }) : 0;
  const programmeRemaining = !programmeCoverageComplete || programme?.capacity == null ? null : Math.max(0, programme.capacity - programmeAdmissions);
  return { programmeCoverageComplete, admissionLimit: rule.admissionLimit, confirmedAdmissions, pendingApplications: pending, remainingAdmissions: Math.max(0, rule.admissionLimit - confirmedAdmissions), programmeRemaining, participantLimit: rule.participantLimit, participants, remainingParticipants: Math.max(0, rule.participantLimit - participants), available: programmeCoverageComplete && confirmedAdmissions < rule.admissionLimit && participants < rule.participantLimit && (programmeRemaining === null || programmeRemaining > 0) };
}
