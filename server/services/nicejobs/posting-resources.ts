import type { Prisma } from "@prisma/client";
import { AccessError } from "@server/services/authorization/engine";
import type { PostingResource, PostingRole } from "./admin-posting";

export function postingLibraryScope(companyId: string, divisions: string[], now = new Date()): Prisma.NiceJobsKnowledgeVersionWhereInput {
  return {
    content: { companyId, kind: "RESOURCE" }, current: true, status: "PUBLISHED", publishedAt: { not: null }, visibility: "WORKER",
    OR: [{ audience: "COMPANY", organizationId: companyId }, { audience: "DIVISION", organizationId: { in: divisions } }],
    AND: [{ OR: [{ effectiveAt: null }, { effectiveAt: { lte: now } }] }, { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
  };
}

export type PostingLibraryChoice = { id: string; contentId: string; title: string; divisionId: string | null };

export const postingMaterialFields = {
  title: true, summary: true, purpose: true, body: true, url: true, privateReference: true, organizationId: true, transcript: true,
  steps: { orderBy: { order: "asc" }, select: { title: true, instruction: true, checklist: true, warning: true, escalation: true } },
} as const;

export async function attachedPostingFile(db: Prisma.TransactionClient, companyId: string, divisionId: string,
  role: PostingRole | undefined, resourceId: string) {
  const item = role?.resources?.find(resource => resource.id === resourceId);
  if (item?.kind === "library") {
    const source = await db.niceJobsKnowledgeVersion.findFirst({
      where: { ...postingLibraryScope(companyId, [divisionId]), contentId: item.contentId },
      select: { privateReference: true, organizationId: true },
    });
    if (!source?.privateReference) throw new AccessError("Training file unavailable");
    const file = await db.niceJobsContentFile.findFirst({ where: {
      id: source.privateReference, organizationId: source.organizationId, companyId, postingRoleId: null,
    } });
    if (!file) throw new AccessError("Training file unavailable");
    return file;
  }
  if (!role || item?.kind !== "file") throw new AccessError("Job file unavailable");
  const file = await db.niceJobsContentFile.findFirst({ where: { id: item.fileId, companyId, organizationId: divisionId, postingRoleId: role.id } });
  if (!file) throw new AccessError("Job file unavailable");
  return file;
}

export function visibleResource(item: PostingResource, mediaType?: string) {
  return item.kind === "file" ? { id: item.id, kind: item.kind, category: item.category, title: item.title, ...(mediaType && { mediaType }) } : item;
}
