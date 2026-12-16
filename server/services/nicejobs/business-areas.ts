import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { canAccessOrganization } from "@server/services/authorization/business-scope";
import { AccessError, createNiceJobsAccessContext } from "@server/services/authorization/engine";
import { operationalEvent } from "@server/services/domain/operational-events";
import { plainText } from "@server/services/security/plain-text";
import { NiceJobsError } from "./input";

type AreaScope = {
  company: { id: string };
  product: { division: { id: string } | null };
  ctx: Awaited<ReturnType<typeof createNiceJobsAccessContext>>;
};

export function canAddBusinessArea({ company, product, ctx }: AreaScope) {
  const careerId = product.division!.id;
  const has = (key: string, id: string) => ctx.organizationIds(key).includes(id);
  return has("nicejobs.job.create", company.id) && (
    has("organization.manage", company.id) ||
    (has("company.manage", careerId) && has("nicejobs.staff.access.manage", careerId) && has("nicejobs.job.create", careerId))
  );
}

export function canCreateDirectoryDivision(scope: AreaScope) {
  return scope.ctx.organizationIds("organization.manage").includes(scope.company.id) || canAddBusinessArea(scope);
}

export async function addCompanyDivision(db: Prisma.TransactionClient, scope: AreaScope, rawName: unknown, source: "directory" | "job") {
  const { company, product, ctx } = scope;
  const directory = source === "directory";
  if (!(directory ? canCreateDirectoryDivision(scope) : canAddBusinessArea(scope)))
    throw new AccessError("Business area creation is unavailable");

  const parsed = plainText(160, 1).safeParse(rawName);
  if (!parsed.success) throw new NiceJobsError(directory ? "Enter a division name of up to 160 characters." : "Enter a business area name of up to 160 characters.");
  const name = parsed.data.replace(/\s+/gu, " ").trim();
  // Both entry points lock the company before matching or inserting a sibling.
  await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${company.id} FOR UPDATE`;
  const [existing] = await db.$queryRaw<{ id: string; name: string; status: string }[]>`
    SELECT id, name, status FROM "Organization"
    WHERE "parentId" = ${company.id} AND type = 'DIVISION' AND lower(name) = lower(${name})
    ORDER BY (status = 'ACTIVE') DESC, id LIMIT 1`;
  if (existing) {
    if (directory) throw new NiceJobsError("That division name is unavailable. Choose another name.");
    if (existing.status !== "ACTIVE") throw new NiceJobsError("An inactive business area already uses that name. Choose another name.");
    if (!ctx.organizationIds("nicejobs.job.create").includes(existing.id)) {
      const refreshed = await createNiceJobsAccessContext(ctx.user!.id, db, undefined, { organizationId: company.id });
      await refreshed.requireAccess("nicejobs.job.create", { organizationId: existing.id });
    }
    return { id: existing.id, name: existing.name };
  }

  const area = await db.organization.create({ data: {
    parentId: company.id, type: "DIVISION", name, slug: "business-area-" + randomUUID(),
  }, select: { id: true, name: true } });
  const actor = { actorUserId: ctx.user!.id, actorPersonId: ctx.user!.personId };
  const inherited = ctx.grants.filter(grant => grant.scope === "GLOBAL" || grant.includeDescendants);
  const postingEditor = !directory || !ctx.organizationIds("organization.manage").includes(company.id);
  if (postingEditor && !canAccessOrganization(inherited, ctx.nodes, "nicejobs.job.create", company.id)) {
    // A delegated posting editor gets only their existing posting capabilities on this new area.
    const postingKeys = ["nicejobs.job.create", ...["nicejobs.job.read", "nicejobs.job.edit", "nicejobs.job.publish",
      "nicejobs.job.pause", "nicejobs.job.archive"].filter(key => {
      const ids = ctx.organizationIds(key);
      return ids.includes(company.id) && ids.includes(product.division!.id);
    })];
    const role = await db.role.create({ data: { organizationId: area.id, key: "nicejobs-area-job-editor",
      name: "Business area job editor", permissions: { create: postingKeys.map(key => ({ permission: { connect: { key } } })) } } });
    const membership = await db.membership.create({ data: { organizationId: area.id, personId: ctx.user!.personId!,
      roles: { create: { roleId: role.id } } } });
    await operationalEvent(db, { ...actor, organizationId: area.id, action: "nicejobs.business_area.posting_access_created",
      entityType: "Membership", entityId: membership.id, result: "SUCCESS", metadata: { roleId: role.id, permissions: postingKeys } });
  }
  await operationalEvent(db, { ...actor, organizationId: company.id, action: "nicejobs.business_area.created",
    entityType: "Organization", entityId: area.id, result: "SUCCESS", metadata: { name: area.name } });
  return area;
}
