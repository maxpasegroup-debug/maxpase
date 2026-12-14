import { readTargetCycles, planCalendarMonth, planTimezone as reportingTimezone, targetForCycle } from "@server/services/nicejobs/monthly-target-history";
import { journeyProfile } from "../nicejobs/journey-profile";
import { readVisionMetadata } from "@server/services/nicejobs/candidate-vision";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { BOSS_EMAIL } from "@server/services/group/identity";
import { isTimezone } from "@client/lib/timezone";
import { buildAuditEventData } from "@server/services/audit/audit-service";

const input = z.object({ timezone: z.string().refine(isTimezone, "Choose a valid timezone") }).strict();
export function defaultTimezone(email: string) { return email === BOSS_EMAIL ? "Asia/Kolkata" : "UTC"; }
export function createAccountPreferences(db: PrismaClient = prisma) {
  async function account(userId: string, reader: Pick<PrismaClient, "user"> = db) {
    const user = await reader.user.findUnique({ where: { id: userId }, select: { id: true, email: true, timezone: true, status: true, jobsPhone: true, emailVerifiedAt: true, person: { select: { niceJobsId: true, status: true, displayName: true, metadata: true } } } });
    if (!user || user.status !== "ACTIVE" || user.person && user.person.status !== "ACTIVE") throw new Error("Account unavailable");
    let introductionLanguage = "en";
    const timezone = user.timezone && isTimezone(user.timezone) ? user.timezone : defaultTimezone(user.email);
    let target: number | null = null;
    const planTimezone = reportingTimezone(user.person?.metadata, timezone);
    let targetCycles: ReturnType<typeof readTargetCycles> = [];

    try {
      const meta = JSON.parse(user.person?.metadata ?? "{}");
      if (typeof meta?.niceJobsIntroLanguagePreference === "string") introductionLanguage = meta.niceJobsIntroLanguagePreference;
      targetCycles = readTargetCycles(meta?.niceJobsEarningTargetHistory);
      const value = targetForCycle(targetCycles, planCalendarMonth(new Date(), planTimezone)) ?? meta?.niceJobsMonthlyEarningTarget;
      if (Number.isSafeInteger(value) && value > 0) target = value;
    } catch { /* Older profiles may have no planning preferences. */ }
    const vision = readVisionMetadata(user.person?.metadata ?? null);
    return { introductionLanguage, planTimezone, targetCycles, target, vision, journey: journeyProfile(user.person?.metadata ?? null), participantId: user.jobsPhone && user.emailVerifiedAt ? user.person?.niceJobsId ?? null : null, email: user.email, name: user.person?.displayName ?? user.email, timezone };
  }
  async function save(userId: string, raw: unknown) {
    const { timezone } = input.parse(raw);
    return db.$transaction(async tx => {
      const user = await tx.user.findUnique({ where: { id: userId }, include: { person: true } });
      if (!user || user.status !== "ACTIVE" || user.person && user.person.status !== "ACTIVE") throw new Error("Account unavailable");
      if (user.person?.metadata && timezone !== user.timezone) {
        let metadata;
        try { metadata = JSON.parse(user.person.metadata); } catch { /* Legacy profiles may have no planning metadata. */ }
        if (metadata && typeof metadata === "object" && !Array.isArray(metadata) &&
            metadata.niceJobsMonthlyEarningTarget && !metadata.niceJobsPlanTimezone) {
          const priorZone = reportingTimezone(null, user.timezone ?? defaultTimezone(user.email));
          const updated = await tx.person.updateMany({ where: { id: user.person.id, metadata: user.person.metadata }, data: {
            metadata: JSON.stringify({ ...metadata, niceJobsPlanTimezone: priorZone })
          } });
          if (updated.count !== 1) throw new Error("Your planning preferences changed. Reload and try again.");
        }
      }
      await tx.user.update({ where: { id: userId }, data: { timezone } });
      await tx.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: user.personId, action: "account.timezone_updated", entityType: "User", entityId: userId, result: "SUCCESS", metadata: { timezone } }) });
      return timezone;
    });
  }
  return { account, save };
}
export const accountPreferences = createAccountPreferences();
