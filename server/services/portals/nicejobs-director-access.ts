import { hasStaffWorkspaceCapabilities } from "@server/services/skillcity/staff-roles";
import { niceJobsPortalAdminRole } from "@server/services/authorization/nicejobs-staff";
import { isLocalPinAdmin } from "@server/services/auth/local-admin-pin";
import { isConfiguredNiceJobsPlatformOwnerEmail } from "@server/services/nicejobs/admin-account";

type DirectorIdentity = {
  userId?: string;
  personStatus: string | null | undefined;
  userStatus: string | null | undefined;
  emailVerifiedAt: Date | null | undefined;
  phoneVerifiedAt: Date | null | undefined;
  personMetadata: string | null | undefined;
};

export function isActiveNiceJobsDirectorIdentity(input: DirectorIdentity) {
  return input.personStatus === "ACTIVE" && input.userStatus === "ACTIVE" && isVerifiedNiceJobsDirectorIdentity(input);
}

export function isVerifiedNiceJobsDirectorIdentity(input: Omit<DirectorIdentity, "personStatus" | "userStatus">) {
  try {
    const metadata = JSON.parse(input.personMetadata ?? "{}");
    if (metadata.staffVerificationMethod === "LOCAL_PIN") return isLocalPinAdmin(input.userId, input.personMetadata);
    return Boolean(input.emailVerifiedAt) && metadata.authenticationRealm === "jobs" && metadata.identitySource === "HR_APPOINTMENT" &&
      metadata.staffOnboarding === "ACTIVE" && (Boolean(input.phoneVerifiedAt) || metadata.staffVerificationMethod === "EMAIL");
  } catch {
    return false;
  }
}

export function hasActiveNiceJobsDirectorRole(input: {
  key: string;
  status: string;
  principalType: string;
  organizationId: string;
  permissions: readonly string[];
}, divisionId: string, adminAppointment = false) {
  const expectedRole = adminAppointment ? niceJobsPortalAdminRole : "nicejobs-director";
  return input.key === expectedRole && input.status === "ACTIVE" && input.principalType === "HUMAN" &&
    input.organizationId === divisionId && hasStaffWorkspaceCapabilities("nicejobs-director", input.permissions);
}

function localPinOwnerMetadata(metadata: string | null | undefined) {
  try {
    const value = JSON.parse(metadata ?? "{}");
    return value?.authenticationRealm === "jobs" && value.identitySource === "HR_APPOINTMENT" &&
      value.staffOnboarding === "ACTIVE" && value.staffVerificationMethod === "LOCAL_PIN";
  } catch {
    return false;
  }
}

export async function activeDirectorMembership(db: import("@prisma/client").Prisma.TransactionClient, userId: string, divisionId: string) {
  const account = await db.user.findUnique({ where: { id: userId }, select: { email: true, personId: true, status: true, emailVerifiedAt: true, jobsPhoneVerifiedAt: true, person: { select: { status: true, metadata: true } } } });
  if (!account?.personId) return null;
  const configuredAdmin = account.status === "ACTIVE" && account.person?.status === "ACTIVE" && isConfiguredNiceJobsPlatformOwnerEmail(account.email);
  const activeIdentity = configuredAdmin || isActiveNiceJobsDirectorIdentity({ userId, personStatus: account.person?.status, userStatus: account.status, emailVerifiedAt: account.emailVerifiedAt, phoneVerifiedAt: account.jobsPhoneVerifiedAt, personMetadata: account.person?.metadata });
  // The platform owner is explicitly bound to one membership. Keep its LOCAL_PIN appointment usable outside local development.
  const owner = !activeIdentity && account.status === "ACTIVE" && account.person?.status === "ACTIVE" && localPinOwnerMetadata(account.person?.metadata)
    ? await db.niceJobsPlatformOwner.findUnique({ where: { userId }, select: { membershipId: true } })
    : null;
  if (!activeIdentity && !owner) return null;
  const division = await db.organization.findUnique({ where: { id: divisionId }, select: { slug: true, type: true, status: true, parent: { select: { id: true, slug: true, type: true, status: true, company: { select: { status: true } } } } } });
  const company = division?.parent;
  if (division?.slug !== "aira-career-hub" || division.type !== "DIVISION" || division.status !== "ACTIVE" || company?.slug !== "aira-skill-city" || company.type !== "COMPANY" || company.status !== "ACTIVE" || company.company?.status !== "ACTIVE") return null;
  const employment = await db.employment.findFirst({ where: { personId: account.personId, companyId: company.id, status: "ACTIVE" }, select: { id: true } });
  const now = new Date();
  if (!employment || !await db.hrAssignment.findFirst({ where: { employmentId: employment.id, status: "ACTIVE", startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }], brand: { slug: "nice-jobs", organizationId: company.id, parentBrandId: null, status: "ACTIVE" } }, select: { id: true } })) return null;
  const memberships = await db.membership.findMany({
    where: { personId: account.personId, organizationId: divisionId, scopeKey: "hr-nicejobs-director", status: "ACTIVE", projectId: null, AND: [{ OR: [{startDate: null}, {startDate: {lte: now}}] }, { OR: [{endDate: null}, {endDate: {gt: now}}] }] },
    include: { roles: { include: { role: { include: { permissions: { include: { permission: { select: { key: true } } } } } } } } }, take: 2
  });
  if (memberships.length !== 1 || memberships[0].roles.length !== 1) return null;
  if (owner && owner.membershipId !== memberships[0].id) return null;
  const role = memberships[0].roles[0].role;
  let verificationMethod: unknown;
  try { verificationMethod = JSON.parse(account.person?.metadata ?? "{}")?.staffVerificationMethod; } catch { verificationMethod = undefined; }
  const adminAppointment = configuredAdmin || verificationMethod === "EMAIL" || verificationMethod === "LOCAL_PIN";
  return hasActiveNiceJobsDirectorRole({ ...role, organizationId: role.organizationId ?? "", permissions: role.permissions.map(row => row.permission.key) }, divisionId, adminAppointment) ? memberships[0].id : null;
}
