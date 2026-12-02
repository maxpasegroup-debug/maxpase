import { PrismaClient, type Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError, createAccessContext } from "@server/services/authorization/engine";
import { BOSS_EMAIL, groupIdentity } from "./identity";
export function createBossService(client: PrismaClient = prisma) {
  async function authority(userId: string, db: Prisma.TransactionClient = client) {
    const root = await db.organization.findUnique({ where: { slug: groupIdentity.slug }, select: { id: true, name: true, status: true, type: true, parentId: true } });
    if (!root || root.type !== "GROUP" || root.parentId) throw new AccessError("Group unavailable");
    const ctx = await createAccessContext(userId, db, undefined, { organizationId: root.id });
    if (ctx.user?.id !== userId || (await db.user.findUnique({ where: { id: userId }, select: { email: true } }))?.email !== BOSS_EMAIL) throw new AccessError("Boss Panel access denied");
    await ctx.requireAccess("boss.access", { organizationId: root.id });
    await ctx.requireAccess("executive.read", { organizationId: root.id });
    return { ctx, root };
  }
  return { authority };
}
export const bossService = createBossService();
