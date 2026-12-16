import type { Prisma } from "@prisma/client";
import { activeMembershipWhere } from "@server/services/authorization/business-scope";
import { applicantRoleKey } from "./applicant-access";
import { matchQualifications } from "@client/lib/job-offer-matching";
import { canUsePostingEditor } from "./admin-posting";
import { isPublicInHouseOpportunity } from "./in-house-opportunity";
import { publicationIssues } from "./opportunity-configuration";
import { storedConfiguration } from "./programme-checklist";

type Version = Parameters<typeof canUsePostingEditor>[0] & { description: string | null };

/** Only the simple posting editor publishes a complete, machine-checkable set of requirements. */
export function automaticOfferPolicy(version: Version) {
  if (!isPublicInHouseOpportunity(version.engagement) || !canUsePostingEditor(version)) return null;
  const config = storedConfiguration(version.configuration);
  const terms = config?.posting, profile = config?.opportunity;
  if (!terms?.matching || !terms.roles?.length || !profile ||
      terms.eligibility !== matchQualifications(terms.matching) || profile.eligibility !== terms.eligibility ||
      publicationIssues(profile, version.description, version.engagement).length) return null;
  return { criteria: terms.matching, roles: terms.roles, programmeDuration: terms.programmeDuration, profile };
}

export const matchOfferDays = 7;
export const matchOfferEvent = (reference: string) => "nicejobs.offer.match:" + reference;

const organizationMembership = () => ({ ...activeMembershipWhere(), scopeKey: "organization", scope: "ORGANIZATION", projectId: null });

// The same membership check can run from a posting's division or from the candidate.
export function matchingDivisionAccess(scope: { personId: string } | { organizationId: string }) {
  return { OR: [
    { memberships: { none: { ...scope, scopeKey: "organization" } } },
    { memberships: { some: { ...scope, ...organizationMembership() } } },
  ] };
}

export function matchedParticipantScope(careerId: string, divisionId?: string): Prisma.UserWhereInput {
  return { status: "ACTIVE", OR: [{ niceJobsRegistration: null }, { niceJobsRegistration: { status: "APPROVED", divisionId: careerId } }],
    person: { status: "ACTIVE", AND: [
      { memberships: { some: { ...organizationMembership(), organizationId: careerId, roles: { some: { role: { key: applicantRoleKey, status: "ACTIVE", organizationId: careerId } } } } } },
      ...(divisionId ? [matchingDivisionAccess({ organizationId: divisionId })] : []),
    ] } };
}
