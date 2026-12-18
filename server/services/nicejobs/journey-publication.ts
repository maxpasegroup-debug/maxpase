import { initialJourneyJobs, journeyJobKey } from "@client/lib/journey-job-placement";
import { plainText } from "@server/services/security/plain-text";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "./input";

const chapter = z.object({ title: plainText(80,3), description: plainText(240,8) }).strict();
const chapters = z.tuple([chapter, chapter]);
export type FutureChapters = z.infer<typeof chapters>;
export const defaultChapters: FutureChapters = [
  { title: "Mystery Opportunity", description: "The next opportunity will appear here after publication." },
  { title: "Future Opportunity", description: "A later chapter of your journey. Check back for a published opportunity." }
];
export const defaultWelcome = { title: "Welcome to NICEJOBS", description: "Set up your account, complete your application profile and choose a monthly planning target." };
const levelJobs = z.array(z.string().min(1).max(77).nullable()).max(5000);
export const defaultLevelJobs = initialJourneyJobs;
const days = z.number().int().positive().max(36500);
const editorial = z.object({ lessonDays: z.record(z.string(), days).optional(), welcome: chapter, chapters, setupCredit: z.boolean().optional(), levelJobs: levelJobs.optional() }).strict();
export const journeyPublicationInput = z.object({ limits: z.array(days.nullable()).max(5000).optional(), expected: z.string().datetime().nullable(), chapters: chapters.optional(), welcome: chapter.optional(), levelJobs: levelJobs.optional(), jobOrder: z.array(z.string().min(1).max(77)).max(5000).optional() }).strict();

export function readJourneyPublication(raw: string | null | undefined) {
  const value: unknown = raw ? JSON.parse(raw) : defaultChapters;
  return Array.isArray(value) ? { welcome: defaultWelcome, chapters: chapters.parse(value), levelJobs: undefined, setupCredit: undefined, lessonDays: undefined } : editorial.parse(value);
}

// Apply only this posting's changes. Occupied levels can be swapped explicitly in the journey editor.
export async function publishPostingPlacement(db: Prisma.TransactionClient, companyId: string, userId: string, code: string,
  roles: { id: string; journeyLevel?: number }[], expected?: (string | null)[]) {
  const setting = await db.niceJobsPortalSetting.findUnique({ where: { id: "nice-jobs" }, select: { companyId: true, futureChapters: true, updatedAt: true } });
  if (setting && setting.companyId !== companyId) throw new AccessError("Portal unavailable");
  const current = readJourneyPublication(setting?.futureChapters);
  const before = current.levelJobs ?? defaultLevelJobs;
  const next = before.map(key => {
    if (!key || key.split("/")[0] !== code) return key;
    const role = key === code ? roles[0] : roles.find(item => journeyJobKey(code, item.id) === key);
    return role && role.journeyLevel === undefined ? journeyJobKey(code, role.id) : null;
  });
  for (const role of roles) {
    if (!role.journeyLevel) continue;
    const slot = role.journeyLevel - 1;
    if (next[slot]) throw new NiceJobsError("Level " + role.journeyLevel + " already has a job. Choose another level or reorder jobs under Job postings → Job levels.");
    next[slot] = journeyJobKey(code, role.id);
  }
  if (next.length === before.length && next.every((key, i) => key === before[i])) return;
  if (expected && (before.length !== expected.length || before.some((key, i) => key !== expected[i]))) throw new NiceJobsError("Journey levels changed. Reopen the posting before publishing.");
  const data = { futureChapters: JSON.stringify({ ...current, levelJobs: next }), updatedByUserId: userId };
  const saved = setting ? await db.niceJobsPortalSetting.updateMany({
    where: { id: "nice-jobs", companyId, updatedAt: setting.updatedAt }, data,
  }) : await db.niceJobsPortalSetting.createMany({ data: [{ id: "nice-jobs", companyId, ...data }], skipDuplicates: true });
  if (!saved.count) throw new NiceJobsError("Journey levels changed. Refresh and try again.");
  await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, organizationId: companyId, entityType: "NiceJobsPortalSetting",
    entityId: "nice-jobs", action: "nicejobs.journey.jobs_placed", result: "SUCCESS", metadata: { before, after: next, code } }) });
}
