import { plainText } from "@server/services/security/plain-text";
import { randomUUID } from "node:crypto";
import { accountActions } from "@client/lib/nicejobs-account-status";
import type { RegistrationIntroduction } from "../auth/jobs-intro-proof";
import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { hashJobsPin } from "@server/services/auth/jobs-pin";
import { isJobsApplicant } from "../auth/account-realm";
import { jobsPhoneInput, jobsPinInput } from "@server/services/auth/jobs-phone";
import { createSecurityLimiter, securityKey } from "@server/services/security/rate-limit";
import { operationalEvent } from "@server/services/domain/operational-events";
import { NiceJobsError, NiceJobsUnavailable } from "./input";
import { developmentPinSignup } from "@server/services/auth/development-signup";
import { NICEJOBS_TERMS_VERSION, NICEJOBS_PRIVACY_VERSION } from "./legal-versions";
import { airaCareerHub } from "@server/services/domain/company-structure";
import { seedAiraCompany, seedAiraDivision, seedNiceJobsProduct } from "@server/services/domain/aira-seed";
import { workforcePermissions } from "@server/services/authorization/registry";
import { newNiceJobsId } from "./participant-id";

export const applicantPermissionKeys = ["organization.read", "nicejobs.application.self", "notification.read", "sia.access.read"] as const;
export const applicantRoleKey = "nicejobs-public-applicant";
export const applicantRegistrationInput = z.object({
  displayName: plainText(120, 2),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  country: z.string().length(2),
  nationalNumber: z.string().trim().min(4).max(24),
  pin: jobsPinInput.optional(),
  confirmPin: jobsPinInput.optional(),
  acknowledge: z.literal(true)
}).strict().refine(value => value.pin === value.confirmPin, "PINs must match");

async function registrationDivision(db: Prisma.TransactionClient, prepare: boolean) {
  const readCompany = () => db.organization.findUnique({ where: { slug: "aira-skill-city" }, select: { id: true, type: true, status: true, company: { select: { status: true } } } });
  let company = await readCompany();
  if (prepare && !company) {
    await seedAiraCompany(db);
    company = await readCompany();
  }
  if (!company || company.type !== "COMPANY" || company.status !== "ACTIVE" || company.company?.status !== "ACTIVE") {
    throw new NiceJobsUnavailable("An active AIRA Skill City company and profile are required.");
  }
  const companyId = company.id;
  const readProduct = () => db.product.findUnique({ where: { organizationId_slug: { organizationId: companyId, slug: "nice-jobs" } }, select: { status: true, division: { select: { id: true, slug: true, type: true, parentId: true, status: true } } } });
  let product = await readProduct();
  if (prepare && !product) {
    const division = await seedAiraDivision(db, companyId, airaCareerHub);
    await seedNiceJobsProduct(db, companyId, division.id);
    product = await readProduct();
  }
  const career = product?.division;
  if (!product || product.status !== "ACTIVE" || !career || career.type !== "DIVISION" || career.slug !== airaCareerHub.slug || career.parentId !== companyId || career.status !== "ACTIVE") {
    throw new NiceJobsUnavailable("An active Nice Jobs product linked to AIRA Career Hub is required.");
  }
  return career;
}

async function registrationPermissions(db: Prisma.TransactionClient, prepare: boolean) {
  const readPermissions = () => db.permission.findMany({ where: { key: { in: [...applicantPermissionKeys] } }, select: { id: true, key: true, scope: true }, take: 5 });
  let permissions = await readPermissions();
  if (prepare && permissions.length < applicantPermissionKeys.length) {
    const missing = new Set<string>(applicantPermissionKeys);
    for (const permission of permissions) missing.delete(permission.key);
    for (const definition of workforcePermissions.filter(permission => missing.has(permission.key))) {
      await db.permission.upsert({ where: { key: definition.key }, update: {}, create: definition });
    }
    permissions = await readPermissions();
  }
  if (permissions.length !== applicantPermissionKeys.length || permissions.some(permission => permission.scope !== "GROUP")) {
    throw new NiceJobsUnavailable("The Nice Jobs applicant permission definitions need review.");
  }
  return permissions;
}

export class ApplicantContactConflict extends NiceJobsError {
  constructor(readonly matchingUserId?: string) {
    super("These contact details are already in use. Sign in with your PIN, or continue email verification if you haven’t finished signup.");
  }
}

async function checkSignupContacts(db: Prisma.TransactionClient, email: string, phone: string, reuseDeletedContacts = false) {
  const owner = { id: true, status: true } as const;
  const [emailOwner, phoneOwner, person] = await Promise.all([
    db.user.findUnique({ where: { email }, select: owner }),
    db.user.findUnique({ where: { jobsPhone: phone }, select: owner }),
    db.person.findUnique({ where: { email }, select: { id: true, status: true, metadata: true, users: { select: owner } } }),
  ]);
  if (!emailOwner && !phoneOwner && !person) return;
  const conflict = new ApplicantContactConflict(emailOwner?.status === "ACTIVE" && emailOwner.id === phoneOwner?.id ? emailOwner.id : undefined);
  const owners = [...(person?.users ?? [])];
  if (emailOwner) owners.push(emailOwner);
  if (phoneOwner) owners.push(phoneOwner);
  if (!reuseDeletedContacts || owners.some(user => user.status !== "ARCHIVED")) throw conflict;

  // Older installations can have a deleted Jobs user with a retained person or no deletion event.
  // The original signup event distinguishes those contacts from other products' directory records.
  const registration = { action: "nicejobs.applicant.registered", entityType: "User", result: "SUCCESS" as const,
    organization: { slug: airaCareerHub.slug } };
  if (person && !person.users.length) {
    if (person.status === "SUSPENDED" || person.status === "INACTIVE" || !isJobsApplicant(person.metadata)) throw conflict;
    const removed = await db.auditEvent.findFirst({ where: { ...registration, actorPersonId: person.id,
      actorUserId: null, entityId: { not: null } }, select: { entityId: true } });
    if (!removed?.entityId || await db.user.findUnique({ where: { id: removed.entityId }, select: { id: true } })) throw conflict;
  }
  const ids = [...new Set(owners.map(user => user.id))];
  if (ids.length) {
    const events = await db.auditEvent.findMany({ where: { entityId: { in: ids }, OR: [
      { entityType: "User", action: accountActions.DELETE.event, result: "SUCCESS" }, registration,
    ] }, select: { action: true, entityId: true, actorUserId: true, actorPerson: { select: { metadata: true } } } });
    const closed = new Set(events.filter(event => event.action === accountActions.DELETE.event ||
      (event.actorUserId === event.entityId && isJobsApplicant(event.actorPerson?.metadata))).map(event => event.entityId));
    if (ids.some(id => !closed.has(id))) throw conflict;
  }

  // These writes commit with the fresh person and user. Foreign keys and historical records retain their original IDs.
  if (emailOwner) await db.user.updateMany({ where: { id: emailOwner.id, status: "ARCHIVED", email },
    data: { email: `deleted-${randomUUID()}@accounts.invalid` } });
  if (phoneOwner) await db.user.updateMany({ where: { id: phoneOwner.id, status: "ARCHIVED", jobsPhone: phone },
    data: { jobsPhone: null } });
  if (person) await db.person.updateMany({ where: { id: person.id, email, users: person.users.length
    ? { every: { id: { in: ids }, status: "ARCHIVED" } } : { none: {} } },
    data: { email: null } });
}

export function createApplicantAccess(client: PrismaClient = prisma) {
  const consume = createSecurityLimiter(client);
  async function register(raw: unknown, localPinSignup = false, introduction?: RegistrationIntroduction) {
    const testing = localPinSignup && developmentPinSignup();
    if (!testing) await consume("nicejobs:registration:global", 20, 60);
    const data = applicantRegistrationInput.parse(raw);
    if (localPinSignup && (!testing || !data.pin)) throw new NiceJobsError("Local PIN registration is unavailable.");
    if (["boss@nicejobs.online", "boss@maxpase.com"].includes(data.email)) throw new ApplicantContactConflict();
    const phone = jobsPhoneInput.parse({ country: data.country, nationalNumber: data.nationalNumber });
    if (localPinSignup) {
      const match = await client.user.findUnique({ where: { email: data.email, jobsPhone: phone, status: "ACTIVE" }, select: { id: true } });
      if (match) throw new ApplicantContactConflict(match.id);
    }
    if (!testing) {
      await consume(securityKey("nicejobs:registration:account", data.email), 3, 3600);
      await consume(securityKey("nicejobs:registration:phone", phone), 3, 3600);
    }
    const jobsPinHash = data.pin ? await hashJobsPin(data.pin) : null;
    const save = () => client.$transaction(async db => {
      const career = await registrationDivision(db, localPinSignup);
      await checkSignupContacts(db, data.email, phone, true);
      const permissions = await registrationPermissions(db, localPinSignup);
      let role = await db.role.findUnique({ where: { organizationId_key: { organizationId: career.id, key: applicantRoleKey } }, include: { permissions: { include: { permission: { select: { key: true } } }, take: 5 } } });
      if (!role) role = await db.role.create({ data: { organizationId: career.id, key: applicantRoleKey, name: "Nice Jobs applicant", category: "APPLICANT", system: true, description: "Self-service application access in Career Hub only. No worker or management authority.", permissions: { create: permissions.map(permission => ({ permissionId: permission.id })) } }, include: { permissions: { include: { permission: { select: { key: true } } }, take: 5 } } });
      if (role.status !== "ACTIVE" || role.principalType !== "HUMAN" || role.canonical || role.permissions.length !== applicantPermissionKeys.length || role.permissions.some(grant => !applicantPermissionKeys.some(key => key === grant.permission.key))) throw new NiceJobsUnavailable("The Career Hub applicant role needs review.");
      const person = await db.person.create({ data: { displayName: data.displayName, email: data.email, phone, niceJobsId: newNiceJobsId(), metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "SELF_REGISTRATION", contactStatus: "UNVERIFIED", registrationNoticeVersion: 1, ...(localPinSignup ? { developmentPinSignup: true, legalAcceptance: { termsVersion: NICEJOBS_TERMS_VERSION, privacyVersion: NICEJOBS_PRIVACY_VERSION, acceptedAt: new Date().toISOString() } } : {}) }) } });
      const user = await db.user.create({ data: { email: data.email, personId: person.id, jobsPhone: phone, jobsPinHash } });
      if (introduction) await db.niceJobsRegistration.create({ data: { userId: user.id, divisionId: career.id, ...introduction } });
      const membership = await db.membership.create({ data: { personId: person.id, organizationId: career.id, title: "Applicant", scope: "ORGANIZATION", metadata: JSON.stringify({ source: "NICE_JOBS_SELF_REGISTRATION" }), roles: { create: { roleId: role.id } } } });
      await operationalEvent(db, { actorUserId: user.id, actorPersonId: person.id, organizationId: career.id, action: "nicejobs.applicant.registered", entityType: "User", entityId: user.id, result: "SUCCESS", metadata: { membershipId: membership.id, noticeVersion: 1, contactStatus: "UNVERIFIED" } });
      return { userId: user.id };
    }, { timeout: 30000 });
    for (let attempt = 0; ; attempt++) {
      try {
        return await save();
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
        // Concurrent first signups can race to create the same setup records.
        if (attempt === 0 && (code === "P2002" || code === "P2034")) continue;
        if (code === "P2002") await checkSignupContacts(client, data.email, phone);
        throw error;
      }
    }
  }
  return { register };
}

export const applicantAccess = createApplicantAccess();
