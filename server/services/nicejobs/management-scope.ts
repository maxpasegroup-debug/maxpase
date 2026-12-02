import type { createAccessContext } from "@server/services/authorization/engine";

type AccessContext = Pick<Awaited<ReturnType<typeof createAccessContext>>, "nodes" | "organizationIds">;

export function managementDivisionIds(ctx: AccessContext, companyId: string, divisionId: string | undefined, ...permissions: string[]) {
  const grants = permissions.map(key => new Set(ctx.organizationIds(key)));
  return ctx.nodes.filter(node =>
    node.type === "DIVISION" && node.parentId === companyId && (!divisionId || node.id === divisionId) &&
    grants.every(ids => ids.has(node.id))
  ).map(node => node.id);
}
