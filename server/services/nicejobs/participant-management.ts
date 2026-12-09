import { z } from "zod";
import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { createEmployeeService } from "./employee";
import { managementDivisionIds } from "./management-scope";
import { createStaffRoleManagement } from "./staff-role-management";
import { readAboutYouMetadata } from "./candidate-about-you";
import { hasApplicantProfile } from "./journey-profile";
import { createBossService } from "@server/services/group/boss-service";
import { createNiceJobsDirectorInvite } from "@server/services/auth/nicejobs-director-invite";
import { accountChange, accountHistory, applyAccountChange } from "./account-lifecycle";
import { BOSS_EMAIL } from "@server/services/group/identity";

const id = z.string().trim().min(1).max(200);
const scopeInput = z.object({ companyId: id.optional(), divisionId: id.optional() });
const pageInput = scopeInput.extend({ search: z.string().trim().max(120).default(""), after: id.optional(), limit: z.number().int().min(1).max(100).default(25) }).strict();
const registrationInput = pageInput.extend({ setup: z.literal("incomplete").optional() });
const profileBatchSize = 100;
type Page = z.infer<typeof pageInput>;
const result = z.object({
  id: z.string(), personId: z.string(), name: z.string(), niceJobsId: z.string().nullable(), registeredAt: z.string(), metadata: z.string().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED", "ARCHIVED"]),
});
function isParticipantIdentity(metadata: string | null) {
  try {
    const person = JSON.parse(metadata ?? "{}");
    return person?.authenticationRealm === "jobs" && person.identitySource === "SELF_REGISTRATION";
  } catch { return false; }
}
const acceptance = z.object({ termsVersion: z.string().min(1), privacyVersion: z.string().min(1), acceptedAt: z.iso.datetime({ offset: true }) });
function personFacts(raw: string | null) {
  try {
    const parsed = z.object({ legalAcceptance: z.unknown().optional(), registrationNoticeVersion: z.number().int().positive().optional() }).safeParse(JSON.parse(raw ?? "{}"));
    const consent = acceptance.safeParse(parsed.data?.legalAcceptance);
    return { noticeVersion: parsed.data?.registrationNoticeVersion ?? null, acceptance: consent.success ? consent.data : null };
  } catch { return { noticeVersion: null, acceptance: null }; }
}

export function createParticipantManagement(client: PrismaClient = prisma) {
  async function access(userId: string, raw: z.infer<typeof scopeInput>, grant: string, db: Prisma.TransactionClient = client) {
    const b = await createEmployeeService(client).internal.boundary(db, userId);
    const divisionId = b.product.division!.id;
    const can = (...keys: string[]) => managementDivisionIds(b.ctx, b.company.id, divisionId, ...keys).includes(divisionId);
    if ((raw.companyId && raw.companyId !== b.company.id) || (raw.divisionId && raw.divisionId !== divisionId) ||
        !can("nicejobs.command.read", "person.read", grant)) throw new AccessError("Career Hub directory unavailable");
    return { companyId: b.company.id, productId: b.product.id, divisionId, personId: b.personId, can };
  }

  async function registrations(divisionId: string, q: Page, includeMetadata: boolean, asOf: Date, participantId?: string, db: Prisma.TransactionClient = client) {
    const rows = await db.$queryRaw`
      SELECT u.id, u.status, p.id AS "personId", p."displayName" AS name, p."niceJobsId",
             ${includeMetadata ? Prisma.sql`p.metadata` : Prisma.sql`NULL::text`} AS metadata,
             to_char(min(e."createdAt") AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "registeredAt"
      FROM "AuditEvent" e
      JOIN "User" u ON u.id = e."entityId"
      JOIN "Person" p ON p.id = u."personId"
      WHERE e."organizationId" = ${divisionId} AND e.action = 'nicejobs.applicant.registered'
        AND e."entityType" = 'User' AND e.result = 'SUCCESS' AND e."createdAt" <= ${asOf}
        ${participantId ? Prisma.sql`AND u.id = ${participantId}` : Prisma.empty}
        ${q.after ? Prisma.sql`AND u.id > ${q.after}` : Prisma.empty}
        ${q.search ? Prisma.sql`AND (strpos(lower(p."displayName"), lower(${q.search})) > 0
                                  OR strpos(lower(p."niceJobsId"), lower(${q.search})) > 0)` : Prisma.empty}
      GROUP BY u.id, p.id ORDER BY u.id LIMIT ${q.limit + 1}`;
    return z.array(result).parse(rows);
  }

  async function* directoryPages(divisionId: string, q: z.infer<typeof registrationInput>, canReadSetup: boolean) {
    const asOf = new Date();
    let after = q.after;
    for (;;) {
      const rows = await registrations(divisionId, { ...q, after }, canReadSetup, asOf);
      yield rows.flatMap(({ metadata, ...row }) => {
        const profileComplete = canReadSetup ? hasApplicantProfile(metadata) : null;
        return q.setup && (profileComplete || row.status === "ARCHIVED") ? [] : [{ ...row, profileComplete }];
      });
      if (rows.length <= q.limit) return;
      after = rows[rows.length - 1].id;
    }
  }

  async function list(userId: string, raw: unknown = {}) {
    const q = registrationInput.parse(raw), scope = await access(userId, q, "audit.read");
    const canReadSetup = scope.can("nicejobs.onboarding.read");
    const canReadAccount = scope.can("user.read");
    if (q.setup && !canReadSetup) throw new AccessError("Profile setup unavailable");
    const records = [];
    for await (const page of directoryPages(scope.divisionId, { ...q, limit: q.setup ? profileBatchSize : q.limit }, canReadSetup)) {
      records.push(...page.map(({ status, ...row }) => ({ ...row, status: canReadAccount ? status : null })));
      if (records.length > q.limit) return { records: records.slice(0, q.limit), next: records[q.limit - 1].id, canReadSetup, canReadAccount };
    }
    return { records, next: null, canReadSetup, canReadAccount };
  }

  async function incompleteProfileCount(userId: string, raw: unknown = {}) {
    const scope = await access(userId, scopeInput.strict().parse(raw), "audit.read");
    if (!scope.can("nicejobs.onboarding.read")) return null;
    let count = 0;
    for await (const page of directoryPages(scope.divisionId, { setup: "incomplete", search: "", limit: profileBatchSize }, true)) count += page.length;
    return count;
  }

  function mayManageAccount(scope: Awaited<ReturnType<typeof access>>, row: z.infer<typeof result>, email: string) {
    return scope.can("user.read", "user.update") && scope.personId !== row.personId &&
      email !== BOSS_EMAIL && isParticipantIdentity(row.metadata);
  }

  async function changeAccount(userId: string, raw: unknown) {
    const input = accountChange.parse(raw);
    return client.$transaction(async db => {
      const scope = await access(userId, {}, "audit.read", db);
      const [row] = await registrations(scope.divisionId, { search: "", limit: 1 }, true, new Date(), input.targetId, db);
      const account = row && await db.user.findUnique({ where: { id: row.id, personId: row.personId },
        select: { id: true, email: true, updatedAt: true, status: true } });
      if (!account || !mayManageAccount(scope, row, account.email)) throw new AccessError("This participant account is outside your management authority.");
      await applyAccountChange(db, { userId, personId: scope.personId, divisionId: scope.divisionId }, account, input);
    });
  }

  async function detail(userId: string, participantId: string, raw: unknown = {}, historyAfter?: string) {
    const q = scopeInput.strict().parse(raw), scope = await access(userId, q, "audit.read");
    const [row] = await registrations(scope.divisionId, { ...q, search: "", limit: 1 }, true, new Date(), id.parse(participantId));
    if (!row) throw new AccessError("Registration unavailable");
    const { metadata, id: accountId, personId, name, niceJobsId, registeredAt } = row;
    const participant = { id: accountId, personId, name, niceJobsId, registeredAt };
    const [account, history, enrollments, assignments] = await Promise.all([
      scope.can("user.read") ? client.user.findUnique({ where: { id: participant.id, personId: participant.personId },
        select: { email: true, jobsPhone: true, status: true, updatedAt: true, emailVerifiedAt: true, jobsPhoneVerifiedAt: true } }) : null,
      scope.can("user.read") ? accountHistory(client, scope.divisionId, participant.id, historyAfter) : null,
      scope.can("nicejobs.onboarding.read") ? client.niceJobsOnboarding.findMany({
        where: { application: { candidateId: participant.personId, companyId: scope.companyId, divisionId: scope.divisionId,
          area: { version: { template: { companyId: scope.companyId, productId: scope.productId } } } } },
        select: { reference: true, status: true, readinessStatus: true, application: { select: { area: { select: { version: { select: { title: true } } } } } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 11,
      }) : null,
      scope.can("nicejobs.workspace.read") ? client.niceJobsAssignment.findMany({
        where: { divisionId: scope.divisionId, profile: { companyId: scope.companyId, personId: participant.personId },
          version: { template: { companyId: scope.companyId, productId: scope.productId } } },
        select: { id: true, status: true, version: { select: { title: true } } }, orderBy: { id: "desc" }, take: 11,
      }) : null,
    ]);
    return { participant, consent: personFacts(metadata), account, history, canManageAccount: !!account && mayManageAccount(scope, row, account.email),
      aboutYou: enrollments === null ? null : readAboutYouMetadata(metadata),
      profileComplete: enrollments === null ? null : hasApplicantProfile(metadata),
      enrollments: enrollments?.slice(0, 10) ?? null, moreEnrollments: Boolean(enrollments?.[10]),
      assignments: assignments?.slice(0, 10) ?? null, moreAssignments: Boolean(assignments?.[10]) };
  }

  async function mayInvite(userId: string, scope: Awaited<ReturnType<typeof access>>) {
    if (!scope.can("user.read", "user.update", "membership.manage", "membership.assign_role")) return false;
    try { await createBossService(client).authority(userId); return true; }
    catch (error) { if (error instanceof AccessError) return false; throw error; }
  }
  async function staff(userId: string, raw: unknown = {}) {
    const q = pageInput.parse(raw), scope = await access(userId, q, "membership.read");
    const membership = { organizationId: scope.divisionId, projectId: null };
    const showRoles = scope.can("role.read");
    const now = new Date();
    const rows = await client.hrAssignment.findMany({
      where: { ...(q.after && { id: { gt: q.after } }), brand: { organizationId: scope.companyId, slug: "nice-jobs", parentBrandId: null },
        employment: { companyId: scope.companyId, person: { memberships: { some: membership }, ...(q.search && { displayName: { contains: q.search, mode: "insensitive" } }) } } },
      select: { id: true, designation: true, brand: { select: { status: true } }, status: true, startDate: true, endDate: true,
        employment: { select: { status: true, person: { select: { id: true, displayName: true,
          memberships: { where: membership, select: { id: true, scopeKey: true, status: true, startDate: true, endDate: true } } } } } } },
      orderBy: { id: "asc" }, take: q.limit + 1,
    });
    const page = rows.slice(0, q.limit);
    const current = (row: typeof page[number]) => row.status === "ACTIVE" && row.brand.status === "ACTIVE" && row.startDate <= now &&
      (!row.endDate || row.endDate > now) && row.employment.status === "ACTIVE";
    const eligible = page.filter(row => current(row) && row.employment.person.memberships.some(m => m.scopeKey === "hr-nicejobs-director" && m.status === "INVITED"));
    const inviteAccounts = eligible.length && await mayInvite(userId, scope) ? await client.user.findMany({
      where: { personId: { in: eligible.map(row => row.employment.person.id) }, status: "INACTIVE" }, select: { id: true, personId: true },
    }) : [];
    const roleNames = showRoles ? await client.membershipRole.findMany({
      where: { membershipId: { in: page.flatMap(row => row.employment.person.memberships.map(m => m.id)) },
        role: { organizationId: scope.divisionId, principalType: "HUMAN" } },
      select: { membershipId: true, role: { select: { name: true } } }, orderBy: { id: "asc" },
    }) : [];
    const manageable = showRoles ? await createStaffRoleManagement(client).manageable(userId, page.map(row => row.id)) : new Set<string>();
    return { records: page.map(row => ({ id: row.id, name: row.employment.person.displayName,
      designation: row.designation, status: row.status, startDate: row.startDate, endDate: row.endDate,
      canManageAccess: manageable.has(row.id),
      inviteUserId: eligible.includes(row) ? inviteAccounts.find(u => u.personId === row.employment.person.id)?.id : undefined,
      memberships: row.employment.person.memberships.map(m => ({ status: m.status, roles: showRoles ? roleNames.filter(r => r.membershipId === m.id).map(r => r.role.name) : null })) })),
      next: rows.length > q.limit ? rows[q.limit - 1].id : null };
  }
  async function invite(userId: string, targetId: string) {
    const scope = await access(userId, {}, "membership.read");
    if (!await mayInvite(userId, scope)) throw new AccessError("Staff invitation unavailable");
    await createNiceJobsDirectorInvite(client).send(userId, { userId: id.parse(targetId) });
  }
  return { list, incompleteProfileCount, detail, changeAccount, staff, invite };
}
export const participantManagement = createParticipantManagement();
