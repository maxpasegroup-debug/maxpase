import { sanitizePlainText } from "@server/services/security/plain-text";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { readTransaction } from "@server/models/read-transaction";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { requirePortalAccess } from "@server/services/portals/policy";
import { NiceJobsError } from "./input";

const storedVision = z.object({
  dailyMinutes: z.number().int().min(5).max(720).optional(),
  outcome: z.string().trim().min(3).max(160),
  reason: z.string().trim().max(500),
  nextStep: z.string().trim().min(3).max(160)
}).strict();
export const visionInput = storedVision.transform(vision => ({
  ...vision, outcome: sanitizePlainText(vision.outcome), reason: sanitizePlainText(vision.reason),
  nextStep: sanitizePlainText(vision.nextStep)
})).pipe(storedVision);
export type PersonalVision = z.infer<typeof visionInput>;

export function readVisionMetadata(raw: string | null): PersonalVision | null {
  if (!raw) return null;
  try {
    const metadata = JSON.parse(raw);
    return storedVision.safeParse(metadata?.niceJobsVision).data ?? null;
  } catch { return null; }
}

export function createCandidateVision(client: PrismaClient = prisma) {
  async function read(userId: string) {
    return readTransaction(client, async db => {
      await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      return readVisionMetadata(user.person.metadata);
    });
  }
  async function save(userId: string, raw: unknown) {
    const vision = visionInput.parse(raw);
    return client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, personId: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || !user.personId || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      let metadata: Record<string, unknown>;
      try { metadata = JSON.parse(user.person.metadata ?? "{}"); }
      catch { throw new NiceJobsError("Your profile could not be updated. Please contact support."); }
      if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") throw new NiceJobsError("Your profile could not be updated. Please contact support.");
      const updated = await db.person.updateMany({ where: { id: user.personId, metadata: user.person.metadata }, data: { metadata: JSON.stringify({ ...metadata, niceJobsVision: vision }) } });
      if (updated.count !== 1) throw new NiceJobsError("Your profile changed. Reload and try again.");
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: user.personId, organizationId: scope.divisionId, action: "nicejobs.personal_vision.updated", entityType: "Person", entityId: user.personId, result: "SUCCESS", metadata: { fields: Object.keys(vision) } }) });
      return vision;
    }, { timeout: 30_000 });
  }
  return { read, save };
}

export const candidateVision = createCandidateVision();
