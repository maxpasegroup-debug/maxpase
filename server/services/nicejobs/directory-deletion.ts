import type { Prisma } from "@prisma/client";
import { verifyJobsPin } from "@server/services/auth/jobs-pin";
import { NiceJobsError } from "./input";

export async function confirmDirectoryPin(db: Prisma.TransactionClient, userId: string, pin: string) {
  // A PIN reset must not race a deletion authorized with the old PIN.
  await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR SHARE`;
  const user = await db.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { jobsPinHash: true } });
  if (!user?.jobsPinHash || !await verifyJobsPin(pin, user.jobsPinHash))
    throw new NiceJobsError("Check your login PIN and try again.");
}

export async function requireUnusedDivision(db: Prisma.TransactionClient, id: string) {
  const [linked, audience] = await Promise.all([
    db.organization.findFirst({ where: { id, OR: [
      { children: { some: { status: { not: "ARCHIVED" } } } }, { divisionProducts: { some: {} } },
      { programs: { some: {} } }, { projects: { some: {} } }, { tasks: { some: {} } },
      { niceJobsAssignments: { some: {} } }, { niceJobsAreas: { some: {} } }, { registrations: { some: {} } },
      { knowledgeScopes: { some: {} } }, { leadsDivision: { some: {} } },
      { memberships: { some: { status: { in: ["INVITED", "ACTIVE", "SUSPENDED"] }, OR: [
        { roles: { none: {} } }, { roles: { some: { role: { key: { not: "nicejobs-area-job-editor" } } } } },
      ] } } },
    ] }, select: { id: true } }),
    db.niceJobsRecipientGroup.findFirst({ where: { divisionIds: { has: id }, archivedAt: null }, select: { id: true } }),
  ]);
  if (linked || audience) throw new NiceJobsError("This division has linked work, people, or message groups. Move those links before deleting it.");
}
