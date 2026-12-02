import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { createBossService } from "@server/services/group/boss-service";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "@server/services/portals/policy";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { AccessError } from "@server/services/authorization/engine";
import { plainText } from "@server/services/security/plain-text";
import { practiceGuides } from "./participant-practice";
import { NiceJobsError } from "./input";

export const mentorTopic = z.enum(["communication", "aira", "nidus"]);
export type MentorTopic = z.infer<typeof mentorTopic>;
const guideSchema = z.object({
  enabled: z.boolean(), title: plainText(100, 3), introduction: plainText(500, 8),
  turns: z.array(z.object({ question: plainText(320, 5), guidance: plainText(600, 5) }).strict()).length(3),
}).strict();
export type MentorGuide = z.infer<typeof guideSchema>;
const draftSchema = z.object({ guide: guideSchema, authorPersonId: z.string(), submitted: z.boolean() });
const publication = z.object({ guide: guideSchema, version: z.number().int().nonnegative() });
const entry = z.object({ revision: z.number().int().nonnegative(), current: publication, previous: publication.nullable(), draft: draftSchema.nullable() });
const storedSchema = z.partialRecord(mentorTopic, entry);
type Entry = z.infer<typeof entry>;
export type MentorOperation = "SAVE" | "SUBMIT" | "PUBLISH" | "RETURN" | "RESTORE";
const input = z.object({ topic: mentorTopic, revision: z.number().int().nonnegative(), operation: z.enum(["SAVE","SUBMIT","PUBLISH","RETURN","RESTORE"]), guide: guideSchema.optional() }).strict();
const defaultGuide = (topic: MentorTopic) => guideSchema.parse({ ...practiceGuides[topic], enabled: true });
function baseline(topic: MentorTopic): Entry { return { revision: 0, current: { version: 0, guide: defaultGuide(topic) }, previous: null, draft: null }; }
const parse = (raw?: string | null) => storedSchema.parse(raw ? JSON.parse(raw) : {});

export function reviseMentorScenario(state: Entry, command: z.infer<typeof input>, personId: string) {
  if (command.revision !== state.revision) throw new NiceJobsError("This scenario changed. Reload its latest revision.");
  const draft = state.draft;
  const next = { ...state, revision: state.revision + 1 };
  switch (command.operation) {
    case "RESTORE":
    case "SAVE": {
      if (draft?.submitted) throw new NiceJobsError("Return the submission before editing it.");
      const guide = command.operation === "RESTORE" ? state.previous?.guide : command.guide;
      if (!guide) throw new NiceJobsError("Choose a saved scenario version.");
      next.draft = { guide, authorPersonId: personId, submitted: false };
      break;
    }
    case "SUBMIT":
      if (!draft || draft.submitted || draft.authorPersonId !== personId) throw new NiceJobsError("Save your draft before submitting it.");
      next.draft = { ...draft, submitted: true };
      break;
    case "RETURN":
    case "PUBLISH":
      if (!draft?.submitted || draft.authorPersonId === personId) throw new AccessError("An independent reviewer must review this submission.");
      if (command.operation === "RETURN") next.draft = { ...draft, submitted: false };
      else {
        next.previous = state.current;
        next.current = { version: state.current.version + 1, guide: draft.guide };
        next.draft = null;
      }
  }
  return next;
}

export function createMentorControl(client: PrismaClient = prisma) {
  async function read(userId: string, topic: MentorTopic, staff: boolean) {
    return client.$transaction(async tx => {
      const scope = await requirePortalAccess(tx, userId, "jobs");
      const org = { organizationId: scope.divisionId };
      if (staff) {
        if (!scope.directorAppointment) await createBossService(client).authority(userId, tx);
        await scope.ctx.requireAccess("nicejobs.command.read", org);
        await scope.ctx.requireAccess("nicejobs.knowledge.read", org);
      }
      const row = await tx.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: scope.companyId }, select: { mentorPractice: true } });
      const state = parse(row?.mentorPractice)[topic] ?? baseline(topic);
      if (!staff) return { current: state.current, staff: null };
      const allowed = async (key: string) => (await scope.ctx.decide(key, org)).allowed;
      return { current: state.current, staff: { state, personId: scope.ctx.user!.personId, mayEdit: await allowed("nicejobs.knowledge.manage"),
        mayReview: await allowed("nicejobs.knowledge.review"), mayPublish: await allowed("nicejobs.knowledge.publish") } };
    });
  }
  async function save(userId: string, raw: unknown) {
    const cmd = input.parse(raw);
    return client.$transaction(async tx => {
      const { companyId, ctx, divisionId, directorAppointment } = await requirePortalAccess(tx, userId, "jobs");
      if (!directorAppointment) await createBossService(client).authority(userId, tx);
      const org = { organizationId: divisionId };
      for (const key of ["nicejobs.command.read", "nicejobs.knowledge.read",
        ...(["RETURN", "PUBLISH"].includes(cmd.operation) ? ["nicejobs.knowledge.review"] : ["nicejobs.knowledge.manage"]),
        ...(cmd.operation === "PUBLISH" ? ["nicejobs.knowledge.publish"] : [])]) await ctx.requireAccess(key, org);
      const id = "nice-jobs", personId = ctx.user!.personId!;
      const row = await tx.niceJobsPortalSetting.findUnique({ where: { id }, select: { mentorPractice: true, companyId: true, updatedAt: true } });
      if (row && row.companyId !== companyId) throw new AccessError("Settings unavailable.");
      const stored = parse(row?.mentorPractice), state = stored[cmd.topic] ?? baseline(cmd.topic);
      const next = reviseMentorScenario(state, cmd, personId);
      const update = { mentorPractice: JSON.stringify({ ...stored, [cmd.topic]: next }), updatedByUserId: userId };
      if (row) {
        const changed = await tx.niceJobsPortalSetting.updateMany({ where: { id, companyId, updatedAt: row.updatedAt }, data: update });
        if (changed.count !== 1) throw new NiceJobsError("The settings changed. Reload before saving.");
      } else await tx.niceJobsPortalSetting.create({ data: { id, companyId, ...update } });
      await tx.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, actorPersonId: personId, organizationId: divisionId,
        action: "nicejobs.mentor." + cmd.operation.toLowerCase(), entityType: "MentorPracticeScenario", entityId: cmd.topic, result: "SUCCESS",
        metadata: { priorRevision: state.revision, revision: next.revision, publishedVersion: next.current.version, enabled: next.current.guide.enabled } }) });
      return next.revision;
    });
  }
  return { read, save };
}
export const mentorControl = createMentorControl();
