import { describe, expect, it } from "vitest";
import { hasActiveNiceJobsDirectorRole, isActiveNiceJobsDirectorIdentity } from "@server/services/portals/nicejobs-director-access";
import { niceJobsPortalAdminRole } from "@server/services/authorization/nicejobs-staff";

const activeIdentity = {
  personStatus: "ACTIVE",
  userStatus: "ACTIVE",
  emailVerifiedAt: new Date(),
  phoneVerifiedAt: new Date(),
  personMetadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE" })
};
const role = {
  key: "nicejobs-director",
  status: "ACTIVE",
  principalType: "HUMAN",
  organizationId: "career-hub",
  permissions: ["organization.read", "nicejobs.command.read", "nicejobs.job.read", "nicejobs.knowledge.read", "nicejobs.knowledge.manage", "nicejobs.workspace.read"]
};

describe("NICEJOBS Director portal access", () => {
  it("requires active person and account, verified email and phone, and completed HR onboarding", () => {
    expect(isActiveNiceJobsDirectorIdentity(activeIdentity)).toBe(true);
    expect(isActiveNiceJobsDirectorIdentity({ ...activeIdentity, phoneVerifiedAt: null })).toBe(false);
    expect(isActiveNiceJobsDirectorIdentity({ ...activeIdentity, emailVerifiedAt: null })).toBe(false);
    expect(isActiveNiceJobsDirectorIdentity({ ...activeIdentity, userStatus: "INACTIVE" })).toBe(false);
    expect(isActiveNiceJobsDirectorIdentity({ ...activeIdentity, personMetadata: "{}" })).toBe(false);
    expect(isActiveNiceJobsDirectorIdentity({ ...activeIdentity, personMetadata: "invalid" })).toBe(false);
  });

  it("requires the active, human NICEJOBS Director role with its scoped capabilities", () => {
    expect(hasActiveNiceJobsDirectorRole(role, "career-hub")).toBe(true);
    expect(hasActiveNiceJobsDirectorRole({ ...role, status: "SUSPENDED" }, "career-hub")).toBe(false);
    expect(hasActiveNiceJobsDirectorRole({ ...role, principalType: "SERVICE" }, "career-hub")).toBe(false);
    expect(hasActiveNiceJobsDirectorRole({ ...role, organizationId: "another-division" }, "career-hub")).toBe(false);
    expect(hasActiveNiceJobsDirectorRole({ ...role, permissions: ["organization.read"] }, "career-hub")).toBe(false);
  });
  it("accepts email verification for operator-appointed portal administrators", () => {
    const metadata = { authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT", staffOnboarding: "ACTIVE", staffVerificationMethod: "EMAIL" };
    const identity = { ...activeIdentity, phoneVerifiedAt: null, personMetadata: JSON.stringify(metadata) };
    expect(isActiveNiceJobsDirectorIdentity(identity)).toBe(true);
    expect(isActiveNiceJobsDirectorIdentity({ ...identity, emailVerifiedAt: null })).toBe(false);
    expect(isActiveNiceJobsDirectorIdentity({ ...identity, personMetadata: JSON.stringify({ ...metadata, staffOnboarding: "INVITED" }) })).toBe(false);
    expect(isActiveNiceJobsDirectorIdentity({ ...identity, personMetadata: JSON.stringify({ ...metadata, identitySource: "SELF_REGISTRATION" }) })).toBe(false);
    const admin = { ...role, key: niceJobsPortalAdminRole };
    expect(hasActiveNiceJobsDirectorRole(admin, "career-hub", true)).toBe(true);
    expect(hasActiveNiceJobsDirectorRole(admin, "career-hub")).toBe(false);
    expect(hasActiveNiceJobsDirectorRole(role, "career-hub", true)).toBe(false);
    expect(hasActiveNiceJobsDirectorRole(admin, "another-division", true)).toBe(false);
  });
});
