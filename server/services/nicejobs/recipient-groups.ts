import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { AccessError } from "@server/services/authorization/engine";
import { operationalEvent } from "@server/services/domain/operational-events";
import { boundedRead } from "@server/services/domain/query-bounds";
import { plainText } from "@server/services/security/plain-text";
import { NiceJobsError } from "./input";

const id = z.string().min(1).max(200);
const scope = { companyId: id, divisionId: id.optional() };
const fields = { name: plainText(160, 1), divisionIds: z.array(id).min(1).max(100) };
export const recipientGroupCommand = z.discriminatedUnion("kind", [
  z.object({ ...scope, kind: z.literal("create-company-group"), ...fields }).strict(),
  z.object({ ...scope, kind: z.literal("create-division-group"), ...fields }).strict(),
  z.object({ ...scope, kind: z.literal("archive-company-group"), targetId: id }).strict(),
  z.object({ ...scope, kind: z.literal("archive-division-group"), targetId: id }).strict(),
]);

type Boundary = { company: { id: string }; ctx: { nodes: { id: string; parentId: string | null; type: string; status: string }[];
  organizationIds: (permission: string) => string[] } };

export function recipientScopes(b: Boundary, divisionId?: string) {
  const readable = new Set(b.ctx.organizationIds("nicejobs.knowledge.read"));
  const manageable = new Set(b.ctx.organizationIds("nicejobs.knowledge.manage").filter(id => readable.has(id)));
  const divisions = b.ctx.nodes.filter(node => node.parentId === b.company.id && node.type === "DIVISION" && node.status === "ACTIVE" &&
    (!divisionId || node.id === divisionId) && manageable.has(node.id)).map(node => node.id);
  return { divisions, companyWide: !divisionId && manageable.has(b.company.id) };
}

export async function availableRecipientGroups(db: Prisma.TransactionClient, companyId: string, divisions: string[], companyWide: boolean) {
  if (!divisions.length) return [];
  const rows = await boundedRead(take => db.niceJobsRecipientGroup.findMany({
    where: { companyId, archivedAt: null, divisionIds: { hasSome: divisions },
      organizationId: { in: companyWide ? [companyId, ...divisions] : divisions } },
    select: { id: true, name: true, kind: true, organizationId: true, divisionIds: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take,
  }));
  const allowed = new Set(divisions);
  return rows.filter(row => row.divisionIds.every(id => allowed.has(id)));
}

export async function recipientGroupDirectory(db: Prisma.TransactionClient, b: Boundary, divisionId: string | undefined, editor: boolean) {
  const scope = recipientScopes(b, divisionId);
  const [divisions, groups] = await Promise.all([
    boundedRead(take => db.organization.findMany({ where: { id: { in: scope.divisions } }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take })),
    availableRecipientGroups(db, b.company.id, scope.divisions, scope.companyWide),
  ]);
  return { divisions, groups, companyWide: scope.companyWide, canManage: editor && divisions.length > 0 };
}

export async function changeRecipientGroup(db: Prisma.TransactionClient, b: Boundary & { userId: string; personId: string }, editor: boolean, input: z.infer<typeof recipientGroupCommand>) {
  if (!editor) throw new AccessError("Recipient group management unavailable.");
  const scope = recipientScopes(b, input.divisionId);
  const kind = input.kind.endsWith("company-group") ? "COMPANY" : "DIVISION";
  let group: { id: string; organizationId: string };
  const creating = "divisionIds" in input;
  if (creating) {
    const divisionIds = [...new Set(input.divisionIds)].sort();
    if (divisionIds.some(id => !scope.divisions.includes(id)) || (divisionIds.length > 1 && !scope.companyWide))
      throw new AccessError("Recipient divisions are outside your messaging access.");
    const name = input.name.replace(/\s+/gu, " ").trim();
    try {
      group = await db.niceJobsRecipientGroup.create({ data: { companyId: b.company.id, organizationId: divisionIds.length === 1 ? divisionIds[0] : b.company.id,
        divisionIds, name, kind }, select: { id: true, organizationId: true } });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2002") throw new NiceJobsError("A recipient group already uses this name.");
      throw error;
    }
  } else {
    const target = await db.niceJobsRecipientGroup.findFirst({ where: { id: input.targetId, companyId: b.company.id, archivedAt: null, kind } });
    if (!target || !target.divisionIds.every(id => scope.divisions.includes(id)) || (target.organizationId === b.company.id && !scope.companyWide))
      throw new AccessError("Recipient group unavailable.");
    await db.niceJobsRecipientGroup.update({ where: { id: target.id, archivedAt: null }, data: { archivedAt: new Date() } });
    group = target;
  }
  await operationalEvent(db, { actorUserId: b.userId, actorPersonId: b.personId, organizationId: group.organizationId,
    action: creating ? "nicejobs.recipient_group.created" : "nicejobs.recipient_group.archived", entityId: group.id, entityType: "NiceJobsRecipientGroup", result: "SUCCESS" });
}
