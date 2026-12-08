import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@server/models/db";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { plainText } from "@server/services/security/plain-text";
import { NiceJobsError } from "./input";
import { registrationAdminAccess, registrationGrants } from "./registration-admin-access";

export const policyKey = z.enum(["participation", "incentive"]);
const identity = { key: policyKey, version: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/) };
const content = { title: plainText(200, 1), body: plainText(32000, 1) };
const expected = { revision: z.number().int().nonnegative() };
export const policyCommand = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("create"), ...identity, ...content }).strict(),
  z.object({ operation: z.literal("edit"), ...identity, ...expected, ...content }).strict(),
  z.object({ operation: z.enum(["publish", "activate"]), ...identity, ...expected, expectedActive: z.string().max(80) }).strict(),
  z.object({ operation: z.literal("deactivate"), ...identity, ...expected }).strict()
]);

export async function currentRegistrationDocuments(db: Prisma.TransactionClient) {
  const docs = await db.niceJobsRegistrationPolicy.findMany({ where: { active: true }, select: { key: true, version: true, title: true, body: true } });
  if (docs.length !== 2) throw new NiceJobsError("A required policy is unavailable. Save your draft and try submitting again later.");
  return docs;
}

export function createRegistrationPolicies(client: PrismaClient = prisma) {
  async function list(actor: string, page = 1) {
    const scope = await registrationAdminAccess(client, actor);
    const current = await client.niceJobsRegistrationPolicy.findMany({ where: { active: true }, select: { key: true, version: true } });
    const rows = await client.niceJobsRegistrationPolicy.findMany({ skip: (z.number().int().min(1).max(100000).parse(page) - 1) * 20,
      take: 21, orderBy: [{ createdAt: "desc" }, { key: "asc" }, { version: "desc" }] });
    return { policies: rows.slice(0, 20), more: rows.length > 20, current: Object.fromEntries(current.map(row => [row.key, row.version])),
      canEdit: scope.can(registrationGrants.editPolicy), canPublish: scope.can(registrationGrants.publishPolicy) };
  }
  async function update(actor: string, raw: unknown) {
    const cmd = policyCommand.parse(raw);
    return client.$transaction(async db => {
      const authoring = cmd.operation === "create" || cmd.operation === "edit";
      const { divisionId } = await registrationAdminAccess(db, actor, authoring ? registrationGrants.editPolicy : registrationGrants.publishPolicy);
      const { key, version } = cmd;
      // Both required policy families have a permanent initial publication. Serialize switches within one family.
      await db.$queryRaw`SELECT version FROM "NiceJobsRegistrationPolicy" WHERE key = ${key} ORDER BY version FOR UPDATE`;
      const where = { key_version: { key, version } };
      let replaced: string | null = null;
      if (cmd.operation === "create") {
        if (await db.niceJobsRegistrationPolicy.findUnique({ where })) throw new NiceJobsError("This version already exists. Enter a new version.");
        await db.niceJobsRegistrationPolicy.create({ data: { key, version, title: cmd.title, body: cmd.body } });
      } else {
        const row = await db.niceJobsRegistrationPolicy.findUniqueOrThrow({ where });
        if (row.revision !== cmd.revision) throw new NiceJobsError("The policy changed. Refresh before saving.");
        let data: Prisma.NiceJobsRegistrationPolicyUpdateInput;
        if (cmd.operation === "edit") {
          if (row.publishedAt) throw new NiceJobsError("Create a new version to change published policy text.");
          data = { title: cmd.title, body: cmd.body };
        } else if (cmd.operation === "deactivate") {
          if (!row.active) throw new NiceJobsError("This version is already inactive.");
          data = { active: false };
        } else {
          const expectedOperation = row.publishedAt ? "activate" : "publish";
          if (row.active || cmd.operation !== expectedOperation) throw new NiceJobsError("Refresh to see the current publication status.");
          const current = await db.niceJobsRegistrationPolicy.findFirst({ where: { key, active: true } });
          if ((current?.version ?? "") !== cmd.expectedActive) throw new NiceJobsError("The active version changed. Review it before publishing.");
          if (current) {
            replaced = current.version;
            await db.niceJobsRegistrationPolicy.update({ where: { key_version: { key, version: current.version } }, data: { active: false, revision: { increment: 1 } } });
          }
          data = { active: true, ...(cmd.operation === "publish" && { publishedAt: new Date() }) };
        }
        await db.niceJobsRegistrationPolicy.update({ where, data: { ...data, revision: { increment: 1 } } });
      }
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: actor, organizationId: divisionId,
        entityType: "NiceJobsRegistrationPolicy", entityId: key + "/" + version, action: "nicejobs.registration_policy." + cmd.operation,
        result: "SUCCESS", metadata: { key, version, replaced } }) });
    });
  }
  return { list, update };
}

export const registrationPolicies = createRegistrationPolicies();
