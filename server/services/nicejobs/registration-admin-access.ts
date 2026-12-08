import type { Prisma } from "@prisma/client";
import { requirePortalAccess } from "@server/services/portals/policy";

export const registrationGrants = {
  approve: "nicejobs.management.approve", reject: "nicejobs.management.reject",
  evaluate: "nicejobs.application.evaluate", editPolicy: "nicejobs.knowledge.manage", publishPolicy: "nicejobs.knowledge.publish"
} as const;

export async function registrationAdminAccess(db: Prisma.TransactionClient, actor: string, grant?: string) {
  const scope = await requirePortalAccess(db, actor, "jobs");
  const resource = { organizationId: scope.divisionId };
  for (const key of ["nicejobs.application.read", "nicejobs.management.review", ...(grant ? [grant] : [])]) {
    await scope.ctx.requireAccess(key, resource);
  }
  return { divisionId: scope.divisionId, can: (key: string) => scope.ctx.organizationIds(key).includes(scope.divisionId) };
}
