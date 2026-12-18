import { formatJobBonus, formatProgrammeDuration } from "@client/lib/posting-terms";
import type { Prisma } from "@prisma/client";
import { activeMembershipWhere } from "@server/services/authorization/business-scope";
import { applicantRoleKey } from "./applicant-access";
import { matchQualifications } from "@client/lib/job-offer-matching";
import { canUsePostingEditor, roleIncentive } from "./admin-posting";
import { isPublicInHouseOpportunity } from "./in-house-opportunity";
import { publicationIssues } from "./opportunity-configuration";
import { storedConfiguration } from "./programme-checklist";

type Version = Parameters<typeof canUsePostingEditor>[0] & { description: string | null };

/** Only the simple posting editor publishes a complete, machine-checkable set of requirements. */
function postingPolicy(version: Version, purpose: "programme" | "offer") {
  if (!isPublicInHouseOpportunity(version.engagement) || !canUsePostingEditor(version)) return null;
  const config = storedConfiguration(version.configuration);
  const terms = config?.posting, profile = config?.opportunity;
  const criteria = purpose === "programme" ? terms?.programmeMatching ?? terms?.matching
    : terms?.programmeMatching ? undefined : terms?.matching;
  if (!criteria || !terms?.roles?.length || !profile ||
      terms.eligibility !== matchQualifications(criteria) || profile.eligibility !== terms.eligibility ||
      publicationIssues(profile, version.description, version.engagement).length) return null;
  return { criteria, roles: terms.roles, programmeDuration: terms.programmeDuration, profile };
}

export function automaticOfferPolicy(version: Version) {
  return postingPolicy(version, "offer");
}

export function programmeAccessPolicy(version: Version) {
  return postingPolicy(version, "programme");
}

type MatchPolicy = NonNullable<ReturnType<typeof automaticOfferPolicy>>;
export function matchedOfferTerms(version: { description: string | null; engagement: string; number: number },
  policy: MatchPolicy, role: Pick<MatchPolicy["roles"][number], "title" | "incentive" | "admissionIncentiveINR" | "bonus" | "minimumCompletedLevels">,
  candidateName: string, divisionName: string) {
  return { automaticMatch: true, documentKind: "EMPLOYMENT_OFFER", title: role.title + " offer",
    candidateName, company: policy.profile.legalEmployer.legalName, division: divisionName,
    classification: policy.profile.employmentType, engagement: version.engagement, jobTitle: role.title, jobVersion: version.number,
    programmeDuration: policy.programmeDuration && formatProgrammeDuration(policy.programmeDuration),
    bonus: role.bonus && formatJobBonus(role.bonus),
    expectations: version.description, compensation: policy.profile.compensation.text, incentives: roleIncentive(role),
    location: policy.profile.location.text, workArrangement: policy.profile.workArrangement, terms: policy.profile.eligibility,
    minimumCompletedLevels: role.minimumCompletedLevels ?? 0, validityDays: matchOfferDays, declineReasonRequired: false };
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
