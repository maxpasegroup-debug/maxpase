import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { createKnowledgeService } from "@server/services/nicejobs/knowledge";

export async function checkKnowledgeReceipts(db: PrismaClient, companyId: string, divisionId: string, versionId: string) {
  const worker = await db.user.create({ data: { person: { create: { displayName: "Inbox fixture" } }, email: "inbox-worker@example.invalid" } });
  const role = await db.role.create({ data: { organizationId: divisionId, name: "Inbox fixture", key: "inbox-fixture",
    permissions: { create: ["nicejobs.workspace.self", "nicejobs.message.read", "nicejobs.resource.read", "nicejobs.sop.read", "nicejobs.knowledge.ack"].map(key => ({ permission: { connect: { key } } })) } } });
  await db.membership.create({ data: { organizationId: divisionId, personId: worker.personId!, roles: { create: { roleId: role.id } } } });
  const profile = await db.niceJobsWorkerProfile.create({ data: { companyId, personId: worker.personId! } });
  const assignment = await db.niceJobsAssignment.create({ data: { versionId, divisionId, profileId: profile.id, status: "ACTIVE", lifecycle: "ACTIVE", startDate: new Date(), activatedAt: new Date() } });
  const create = (kind: string, title: string, extra: Partial<Prisma.NiceJobsKnowledgeVersionCreateInput> = {}) => db.niceJobsKnowledgeVersion.create({ data: {
    content: { create: { companyId, kind, createdByUserId: worker.id } }, organization: { connect: { id: divisionId } }, owner: { connect: { id: worker.id } },
    assignment: { connect: { id: assignment.id } }, number: 1, status: "PUBLISHED", publishedAt: new Date(), current: true, audience: "ASSIGNMENT",
    title, summary: "Intake material", purpose: "Prepare for intake", requiredAck: true, ...extra,
  } });
  const guide = await create("RESOURCE", "Intake guide", { resourceType: "DOCUMENT", body: "Read the approved questions." });
  const procedure = await create("SOP", "Intake procedure", { steps: { create: { order: 0, title: "Read the guide", instruction: "Open the resource.", resourceVersionId: guide.id } } });
  const message = await create("COMMUNICATION", "Intake update", { communicationType: "ANNOUNCEMENT", body: "Please review the procedure.", relatedVersion: { connect: { id: procedure.id } } });
  const service = createKnowledgeService(db);
  const record = (id: string) => service.detail(worker.id, id, false, undefined, undefined, assignment.id);
  const inbox = (unread: boolean) => service.list(worker.id, { kind: "COMMUNICATION", assignmentId: assignment.id, unread, search: "Intake update", required: true });
  const save = (operation: string) => service.mutate(worker.id, { operation, confirmed: true, versionId: message.id, assignmentId: assignment.id, idempotencyKey: randomUUID() });

  assert.equal((await record(message.id)).version.related?.id, procedure.id);
  assert.equal((await record(procedure.id)).version.steps[0].resource?.id, guide.id);
  assert.equal((await record(guide.id)).relatedSops[0].id, procedure.id);
  assert.ok((await inbox(true)).records.some(row => row.id === message.id));
  await save("READ");
  assert.equal((await inbox(true)).records.length, 0);
  assert.equal((await record(message.id)).receipts[0].acknowledgedAt, null);
  await assert.rejects(save("INBOX_ARCHIVE"), /acknowledgement/);
  await save("ACK");
  assert.ok((await record(message.id)).receipts[0].acknowledgedAt);
  await save("INBOX_ARCHIVE");
  assert.equal((await inbox(false)).records.length, 0);
  assert.ok((await record(message.id)).receipts[0].archivedAt);
  console.log("Verified assignment resources, linked procedures, message read and acknowledgement receipts, and inbox archive.");
}
