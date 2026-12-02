import { collection, link, index, Int32, createId, randomUUID } from "../schema.mjs";
import { enums } from "../enums.mjs";

export const SecurityRateBucket = collection("SecurityRateBucket", {
  _id: { type: String, alias: "id", required: true, default: createId },
  key: { type: String, required: true },
  windowStart: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  count: { type: Int32, required: true, default: 0 },
});
index(SecurityRateBucket, ["key", "windowStart"], { unique: true });
index(SecurityRateBucket, ["expiresAt"], { expireAfterSeconds: 0 });

export const User = collection("User", {
  _id: { type: String, alias: "id", required: true, default: createId },
  email: { type: String, required: true },
  passwordHash: { type: String },
  jobsPhone: { type: String },
  jobsPinHash: { type: String },
  jobsPhoneVerifiedAt: { type: Date },
  emailVerifiedAt: { type: Date },
  timezone: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  personId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(User, "person", "Person", "personId", "users", { onDelete: "SetNull" });
index(User, ["email"], { unique: true });
index(User, ["jobsPhone"], { unique: true });

export const EmailAuthChallenge = collection("EmailAuthChallenge", {
  _id: { type: String, alias: "id", required: true, default: randomUUID },
  userId: { type: String, required: true },
  email: { type: String, required: true },
  purpose: { type: String, required: true },
  otpHash: { type: String, required: true },
  credentialHash: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING" },
  attempts: { type: Int32, required: true, default: 0 },
  expiresAt: { type: Date, required: true },
  consumedAt: { type: Date },
  providerRef: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(EmailAuthChallenge, "user", "User", "userId", "emailAuthChallenges", { onDelete: "Cascade" });
index(EmailAuthChallenge, ["userId", "purpose", "status"]);
index(EmailAuthChallenge, ["expiresAt"]);

export const Session = collection("Session", {
  _id: { type: String, alias: "id", required: true, default: createId },
  userId: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(Session, "user", "User", "userId", "sessions", { onDelete: "Cascade" });
index(Session, ["userId"]);
index(Session, ["expiresAt"]);

export const Person = collection("Person", {
  writeSequence: { type: Int32, required: true, default: 0 },
  niceJobsId: { type: String },
  _id: { type: String, alias: "id", required: true, default: createId },
  displayName: { type: String, required: true },
  legalName: { type: String },
  email: { type: String },
  phone: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  profile: { type: String },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
index(Person, ["niceJobsId"], { unique: true });
index(Person, ["email"], { unique: true });

export const Employment = collection("Employment", {
  _id: { type: String, alias: "id", required: true, default: createId },
  personId: { type: String, required: true },
  companyId: { type: String, required: true },
  status: { type: String, required: true, enum: enums.EmploymentState, default: "DRAFT" },
  startDate: { type: Date },
  endDate: { type: Date },
  designation: { type: String },
  employmentType: { type: String },
  contactEmail: { type: String },
  contactPhone: { type: String },
  emergencyContactName: { type: String },
  emergencyContactRelationship: { type: String },
  emergencyContactPhone: { type: String },
  emergencyContactEmail: { type: String },
  decisionReference: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Employment, "person", "Person", "personId", "employments");
link(Employment, "company", "Organization", "companyId", "employments");
index(Employment, ["companyId", "status"]);
index(Employment, ["personId", "companyId"]);

export const HrAssignment = collection("HrAssignment", {
  _id: { type: String, alias: "id", required: true, default: createId },
  employmentId: { type: String, required: true },
  brandId: { type: String, required: true },
  departmentId: { type: String },
  managerPersonId: { type: String },
  operatingCentreId: { type: String },
  designation: { type: String, required: true },
  status: { type: String, required: true, enum: enums.HrAssignmentState, default: "DRAFT" },
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  decisionReference: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(HrAssignment, "employment", "Employment", "employmentId", "assignments");
link(HrAssignment, "brand", "Brand", "brandId", "hrAssignments");
link(HrAssignment, "department", "Organization", "departmentId", "hrDepartments");
link(HrAssignment, "manager", "Person", "managerPersonId", "managedHrAssignments");
index(HrAssignment, ["employmentId", "status"]);
index(HrAssignment, ["brandId", "status"]);
index(HrAssignment, ["managerPersonId"]);
index(HrAssignment, ["operatingCentreId", "status"]);

export const Membership = collection("Membership", {
  _id: { type: String, alias: "id", required: true, default: createId },
  personId: { type: String, required: true },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  scopeKey: { type: String, required: true, default: "organization" },
  title: { type: String },
  startDate: { type: Date },
  endDate: { type: Date },
  scope: { type: String, required: true, default: "ORGANIZATION" },
  status: { type: String, required: true, enum: enums.MembershipStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Membership, "project", "Project", "projectId", "memberships");
link(Membership, "person", "Person", "personId", "memberships", { onDelete: "Cascade" });
link(Membership, "organization", "Organization", "organizationId", "memberships", { onDelete: "Cascade" });
index(Membership, ["personId", "organizationId", "scopeKey"], { unique: true });
index(Membership, ["projectId"]);
index(Membership, ["organizationId"]);

export const Role = collection("Role", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String },
  key: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String },
  system: { type: Boolean, required: true, default: false },
  canonical: { type: Boolean, required: true, default: false },
  category: { type: String },
  principalType: { type: String, required: true, default: "HUMAN" },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Role, "organization", "Organization", "organizationId", "roles", { onDelete: "Cascade" });
index(Role, ["organizationId", "key"], { unique: true });

export const Permission = collection("Permission", {
  _id: { type: String, alias: "id", required: true, default: createId },
  key: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String },
  scope: { type: String, required: true, enum: enums.PermissionScope },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
index(Permission, ["key"], { unique: true });

export const RolePermission = collection("RolePermission", {
  _id: { type: String, alias: "id", required: true, default: createId },
  roleId: { type: String, required: true },
  permissionId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(RolePermission, "role", "Role", "roleId", "permissions", { onDelete: "Cascade" });
link(RolePermission, "permission", "Permission", "permissionId", "roles", { onDelete: "Cascade" });
index(RolePermission, ["roleId", "permissionId"], { unique: true });

export const MembershipRole = collection("MembershipRole", {
  _id: { type: String, alias: "id", required: true, default: createId },
  membershipId: { type: String, required: true },
  roleId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(MembershipRole, "membership", "Membership", "membershipId", "roles", { onDelete: "Cascade" });
link(MembershipRole, "role", "Role", "roleId", "memberships", { onDelete: "Cascade" });
index(MembershipRole, ["membershipId", "roleId"], { unique: true });

export const AuditEvent = collection("AuditEvent", {
  _id: { type: String, alias: "id", required: true, default: createId },
  actorUserId: { type: String },
  actorPersonId: { type: String },
  organizationId: { type: String },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: String },
  result: { type: String, required: true, enum: enums.AuditResult },
  ipAddress: { type: String },
  userAgent: { type: String },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(AuditEvent, "actorUser", "User", "actorUserId", "auditEvents", { onDelete: "SetNull" });
link(AuditEvent, "actorPerson", "Person", "actorPersonId", "auditEvents", { onDelete: "SetNull" });
link(AuditEvent, "organization", "Organization", "organizationId", "auditEvents", { onDelete: "SetNull" });
index(AuditEvent, ["actorUserId"]);
index(AuditEvent, ["organizationId"]);
index(AuditEvent, ["entityType", "entityId"]);
index(AuditEvent, ["createdAt"]);
