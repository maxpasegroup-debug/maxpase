import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createAccessContext } from "@server/services/authorization/engine";
import { createRegistryDetails } from "@server/services/nicejobs/registry-details";
import { createKnowledgeService } from "@server/services/nicejobs/knowledge";
import { workerKnowledgeWhere } from "@server/services/nicejobs/knowledge-access";

export async function checkRecipientGroups(db: PrismaClient, actor: string, companyId: string, divisionId: string) {
  const registry = createRegistryDetails(db);
  const messages = createKnowledgeService(db);
  const where = { companyId, divisionId };
  const create = (kind: string, name: string, divisionIds = [divisionId]) =>
    registry.updateRegistry(actor, { ...where, kind, name, divisionIds });
  const directory = () => registry.companyRegistry(actor, where);
  assert.equal((await directory()).recipientGroups.canManage, true);
  await assert.rejects(create("create-company-group", "Wrong scope", [companyId]));
  const before = await db.organization.count();
  await create("create-company-group", "Mentor partners");
  await assert.rejects(create("create-company-group", "mentor PARTNERS"), /already uses/i);
  await create("create-division-group", "New intake");
  assert.equal(await db.organization.count(), before);
  const groups = (await directory()).recipientGroups.groups;
  const company = groups.find(g => g.kind === "COMPANY" && g.name === "Mentor partners")!;
  const division = groups.find(g => g.kind === "DIVISION" && g.name === "New intake")!;
  const choices = await messages.options(actor);
  assert.ok(choices.recipientGroups.some(g => g.id === company.id));
  const compose = () => messages.mutate(actor, { confirmed: true, idempotencyKey: randomUUID(), operation: "CREATE", kind: "COMMUNICATION",
    payload: { title: "Office hours", body: "Meet tomorrow.", communicationType: "ANNOUNCEMENT", audience: "RECIPIENT_GROUP", organizationId: divisionId, recipientGroupId: company.id } });
  const message = await compose();
  assert.equal((await messages.detail(actor, message.id, true)).version.recipientGroup?.name, company.name);
  await db.niceJobsKnowledgeVersion.update({ where: { id: message.id }, data: { current: true, publishedAt: new Date(), status: "PUBLISHED" } });
  const ctx = await createAccessContext(actor, db);
  const visible = (id: string) => db.niceJobsKnowledgeVersion.count({ where: { id:message.id, AND: [
    workerKnowledgeWhere({...ctx,organizationIds:() => [id]}, { id:"worker", divisionId:id, versionId:"version", managerId:null, version:{templateId:"job"} }, companyId, "COMMUNICATION", new Date()),
  ] } });
  assert.equal(await visible(divisionId), 1);
  assert.equal(await visible("different-division"), 0);
  for (const group of [company, division]) {
    await registry.updateRegistry(actor, { ...where, kind: group.kind === "COMPANY" ? "archive-company-group" : "archive-division-group", targetId: group.id });
  }
  assert.ok(!(await messages.options(actor)).recipientGroups.some(row => row.id === company.id || row.id === division.id));
  assert.equal(await visible(divisionId), 1);
  assert.equal(await visible("different-division"), 0);
  await assert.rejects(compose(), /available recipient group/i);
  // Multi-division groups need company messaging access and remain limited to their included divisions.
  const other = await db.organization.findFirstOrThrow({ where: { parentId: companyId, type: "DIVISION", id: { not: divisionId } } });
  await assert.rejects(registry.updateRegistry(actor, { companyId, kind:"create-company-group", name:"Shared intake", divisionIds:[divisionId,other.id] }));
  const user = await db.user.findUniqueOrThrow({ where: { id:actor } });
  const role = await db.role.create({ data: { name:"Messaging fixture", key:"recipient-group-test", organizationId:companyId,
    permissions: { create: ["nicejobs.knowledge.read","nicejobs.knowledge.manage"].map(key => ({permission:{connect:{key}}})) } } });
  await db.membership.create({ data: { personId:user.personId!, organizationId:companyId, scope:"DESCENDANTS", roles:{create:{roleId:role.id}} } });
  await registry.updateRegistry(actor, { companyId, kind:"create-company-group", name:"Shared intake", divisionIds:[divisionId,other.id] });
  const shared = (await messages.options(actor)).recipientGroups.find(group => group.name === "Shared intake")!;
  assert.equal(shared.organizationId, companyId);
  const draft = await messages.mutate(actor, { operation:"CREATE", confirmed:true, idempotencyKey:randomUUID(), kind:"COMMUNICATION",
    payload:{title:"Two divisions",body:"Schedule update",communicationType:"ANNOUNCEMENT",audience:"RECIPIENT_GROUP",organizationId:companyId,recipientGroupId:shared.id} });
  await db.niceJobsKnowledgeVersion.update({ where:{id:draft.id}, data:{current:true,publishedAt:new Date(),status:"PUBLISHED"} });
  for (const id of [divisionId, other.id, "unrelated"]) {
    const criteria = workerKnowledgeWhere({...ctx, organizationIds:() => [id]}, {id:"worker",divisionId:id,versionId:"v",managerId:null,version:{templateId:"j"}},companyId,"COMMUNICATION",new Date());
    assert.equal(await db.niceJobsKnowledgeVersion.count({where:{id:draft.id,AND:[criteria]}}), id === "unrelated" ? 0 : 1);
  }
  // The NICEJOBS directory uses company permissions and does not enroll any participants.
  const createIndependent = { ...where, kind: "create-independent-company", name: "North  Studio" };
  assert.equal((await directory()).canManageIndependent, false);
  await assert.rejects(registry.updateRegistry(actor, createIndependent), /directory management/i);
  const directorRole = await db.role.findFirstOrThrow({ where: { organizationId: divisionId, key: "nicejobs-director" } });
  for (const key of ["company.read", "company.manage"]) {
    await db.rolePermission.create({ data: { role: { connect: { id: directorRole.id } }, permission: { connect: { key } } } });
  }
  const groupsBefore = await db.niceJobsRecipientGroup.count();
  assert.ok((await registry.companyRegistry(actor, { companyId })).divisions.some(row => row.id === other.id));
  assert.deepEqual((await directory()).divisions.map(row => row.id), [divisionId]);
  const attempts = await Promise.allSettled([registry.updateRegistry(actor, createIndependent), registry.updateRegistry(actor, createIndependent)]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  const independent = (await directory()).independentCompanies.find(row => row.name === "North Studio");
  assert.ok(independent);
  assert.equal(await db.niceJobsRecipientGroup.count(), groupsBefore);
  assert.equal(await db.organization.count(), before);
  await assert.rejects(registry.updateRegistry(actor, { ...createIndependent, name: "NORTH STUDIO" }), /already uses/i);
  await assert.rejects(registry.updateRegistry(actor, { ...createIndependent, companyId: "another-company" }));
  const edit = { ...where, recordId: independent.id, expected: independent.expected, kind: "independent-company", name: "North Studio Ltd" };
  await registry.updateRegistry(actor, edit);
  await assert.rejects(registry.updateRegistry(actor, edit), /details have changed/i);
  const updated = (await directory()).independentCompanies.find(row => row.id === independent.id)!;
  assert.equal(updated.name, edit.name);
  await registry.updateRegistry(actor, { ...where, recordId: updated.id, expected: updated.expected, kind: "archive-independent-company" });
  assert.ok(!(await directory()).independentCompanies.some(row => row.id === updated.id));
  const auditCount = await db.auditEvent.count({ where: { entityId: updated.id, entityType: "NiceJobsIndependentCompany" } });
  assert.equal(auditCount, 3);
  console.log("Verified independent company permissions, concurrent create, edit, archive and audit history.");
  console.log("Verified scoped recipient groups, duplicate handling, composer choices, participant visibility and archive history.");
}
