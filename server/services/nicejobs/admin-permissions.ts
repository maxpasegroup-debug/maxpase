import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { createNiceJobsAccessContext } from "@server/services/authorization/engine";
import { staffAccessPermission } from "@server/services/authorization/nicejobs-staff";
import { niceJobsPlatformPermissions } from "@server/services/authorization/registry";
import { configuredNiceJobsPlatformOwnerEmail } from "./admin-account";
import { createEmployeeService } from "./employee";

export const adminPermissions = {
  async read(userId: string) {
    return readTransaction(prisma, async db => {
      const actor = await createEmployeeService().internal.boundary(db, userId);
      await actor.ctx.requireAccess(staffAccessPermission, { organizationId: actor.product.division!.id });
      const owner = await db.niceJobsPlatformOwner.findUnique({
        where: { productId: actor.product.id },
        select: { userId: true, user: { select: { email: true, person: { select: { displayName: true } } } } },
      }) ?? await db.user.findFirst({
        where: { email: { equals: configuredNiceJobsPlatformOwnerEmail(), mode: "insensitive" }, status: "ACTIVE", person: { status: "ACTIVE" } },
        select: { id: true, email: true, person: { select: { displayName: true } } },
      }).then(user => user ? { userId: user.id, user: { email: user.email, person: user.person } } : null);
      if (!owner) return null;
      const ctx = owner.userId === userId ? actor.ctx : await createNiceJobsAccessContext(owner.userId, db, undefined, { organizationId: actor.company.id });
      const granted = ctx.isNiceJobsOwner ? niceJobsPlatformPermissions.filter(p => ctx.organizationIds(p.key).includes(actor.company.id)) : [];
      return { name: owner.user.person?.displayName, email: owner.user.email, active: ctx.isNiceJobsOwner, keys: granted.map(p => p.key) };
    });
  },
};
