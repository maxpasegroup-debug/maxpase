import type { Prisma } from "@prisma/client";
import { AccessError } from "@server/services/authorization/engine";
import type { PostingResource, PostingRole } from "./admin-posting";

export async function attachedPostingFile(db: Prisma.TransactionClient, companyId: string, divisionId: string,
  role: PostingRole | undefined, resourceId: string) {
  const item = role?.resources?.find(resource => resource.id === resourceId);
  if (!role || item?.kind !== "file") throw new AccessError("Job file unavailable");
  const file = await db.niceJobsContentFile.findFirst({ where: { id: item.fileId, companyId, organizationId: divisionId, postingRoleId: role.id } });
  if (!file) throw new AccessError("Job file unavailable");
  return file;
}

export function visibleResource(item: PostingResource) {
  return item.kind === "file" ? { id: item.id, kind: item.kind, category: item.category, title: item.title } : item;
}
