import type { Prisma } from "@prisma/client";
import { AccessError, createAccessContext } from "@server/services/authorization/engine";
import { siteById, type PortalId } from "./sites";
import { JobsAccountRestricted } from "../auth/jobs-account-status";
import { isConfiguredNiceJobsPlatformOwnerEmail } from "@server/services/nicejobs/admin-account";

export async function requirePortalAccess(db: Prisma.TransactionClient, userId: string, id: PortalId, _credentialSetup = false) {
  const site = siteById(id);
  if (!site || id !== "jobs") throw new AccessError("Gateway unavailable");
  const division = await db.organization.findUnique({ where: { slug: site.divisionSlug }, select: { id: true, type: true, status: true, parent: { select: { id: true, slug: true, type: true, status: true, company: { select: { status: true } } } } } });
  if (!division || division.type !== "DIVISION" || division.status !== "ACTIVE" || division.parent?.slug !== "aira-skill-city" || division.parent.type !== "COMPANY" || division.parent.status !== "ACTIVE" || division.parent.company?.status !== "ACTIVE") throw new AccessError("Gateway unavailable");
  const product = await db.product.findUnique({ where: { organizationId_slug: { organizationId: division.parent.id, slug: "nice-jobs" } }, select: { divisionId: true, status: true } });
  if (!product || product.divisionId !== division.id || product.status !== "ACTIVE") throw new AccessError("Gateway unavailable");
  const account = await db.user.findUnique({ where: { id: userId }, select: { email: true, personId: true, status: true, emailVerifiedAt: true, jobsPhoneVerifiedAt: true, person: { select: { status: true, metadata: true, displayName: true } } } });
  let metadata: Record<string, unknown> = {};
  try { metadata = JSON.parse(account?.person?.metadata ?? "{}"); } catch { throw new AccessError("NICEJOBS account needs review"); }
  const directorAppointment = isConfiguredNiceJobsPlatformOwnerEmail(account?.email) || metadata?.identitySource === "HR_APPOINTMENT";
  const scope = { organizationId: division.id };
  const appointment = directorAppointment && account?.personId ? await db.membership.findFirst({ where: { personId: account.personId, organizationId: division.id,
    scopeKey: "hr-nicejobs-director", status: { in: ["ACTIVE", "SUSPENDED"] } }, select: { id: true, status: true } }) : null;
  if (appointment?.status === "SUSPENDED") throw new JobsAccountRestricted("suspended");
  const ctx = await createAccessContext(userId, db, undefined, scope);
  await ctx.requireAccess("organization.read", scope);
  if (directorAppointment) {
    if (!appointment || !ctx.grants.some(g => g.membershipId === appointment.id && g.key === "nicejobs.command.read")) throw new AccessError("Active NICEJOBS Director appointment required");
  }
  return { displayName: account?.person?.displayName?.trim() || "My profile", directorAppointment, site, divisionId: division.id, companyId: division.parent.id, ctx };
}
