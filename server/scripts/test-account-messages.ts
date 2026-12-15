import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { accountMessages, accountAlertType } from "@server/services/nicejobs/account-messages";
import { createKnowledgeService } from "@server/services/nicejobs/knowledge";
import { participantNotificationLinks } from "@server/services/nicejobs/participant-notifications";

export async function checkAccountMessages(db: PrismaClient, authorId:string, divisionId:string, authorRoleId:string) {
  const service = createKnowledgeService(db);
  const role = async (key:string, permissions:string[]) => db.role.create({data:{
    key, name:key, organizationId:divisionId,
    permissions:{create:permissions.map(key=>({permission:{connect:{key}}}))},
  }});
  const member = async (name:string, roleId:string, registered=false) => {
    const user = await db.user.create({data:{email:name+"@example.invalid",person:{create:{displayName:name}},
      ...(registered && {niceJobsRegistration:{create:{division:{connect:{id:divisionId}}}}})}});
    await db.membership.create({data:{organizationId:divisionId,personId:user.personId!,roles:{create:{roleId}}}});
    return user.id;
  };
  const applicants = await role("message-fixture-applicant",["organization.read","notification.read"]);
  const reviews = await role("message-fixture-review",["organization.read","nicejobs.knowledge.read","nicejobs.knowledge.review"]);
  const recipient = await member("Recipient",applicants.id,true);
  const other = await member("Other",applicants.id,true);
  const reviewer = await member("Reviewer",reviews.id);
  await db.rolePermission.create({data:{role:{connect:{id:authorRoleId}},permission:{connect:{key:"notification.generate"}}}});
  const choices = await service.options(authorId,true);
  assert.ok(choices.registered.some(u=>u.id===recipient));
  assert.ok(!choices.registered.some(u=>u.id===reviewer));
  const draft = (recipientUserId:string) => service.mutate(authorId,{operation:"CREATE",kind:"COMMUNICATION",confirmed:true,idempotencyKey:randomUUID(),
    payload:{audience:"REGISTERED_USER",organizationId:divisionId,recipientUserId,title:"Orientation reminder",body:"Choose your orientation time.",communicationType:"REMINDER",requiredAck:true}});
  await assert.rejects(draft(reviewer),/Registered participant unavailable/);
  const {id} = await draft(recipient);
  const mutate = (actor:string, operation:string, revision:number, extra={}) => service.mutate(actor,{
    operation, versionId:id, revision, confirmed:true, idempotencyKey:randomUUID(), ...extra,
  });
  assert.equal((await accountMessages(recipient,id)).rows.length,0);
  await mutate(authorId,"SUBMIT",0);
  await mutate(reviewer,"REVIEW",1,{reason:"Checked the recipient and orientation instructions"});
  await mutate(authorId,"PUBLISH",2);
  assert.equal((await accountMessages(recipient,id)).rows[0]?.communicationTemplate?.body,"Choose your orientation time.");
  assert.ok((await accountMessages(recipient)).rows.some(row=>row.id===id));
  assert.equal((await accountMessages(other,id)).rows.length,0);
  const notices = await db.notification.findMany({where:{type:accountAlertType}});
  assert.deepEqual(notices.map(n=>n.recipientUserId),[recipient]);
  assert.equal((await participantNotificationLinks(recipient,notices))[0].destination,
    "?view=notifications&section=account-messages&versionId="+id);
  const acknowledge = (actor:string) => service.mutate(actor,{operation:"ACK",versionId:id,confirmed:true,idempotencyKey:randomUUID()});
  await assert.rejects(acknowledge(other),/unavailable/);
  await acknowledge(recipient);
  assert.ok((await accountMessages(recipient,id)).rows[0].recipientAcknowledgedAt);
  await mutate(authorId,"ARCHIVE",3,{reason:"Session ended"});
  assert.equal((await accountMessages(recipient,id)).rows.length,0);
  console.log("Verified registered recipient selection, private delivery before job assignment, acknowledgement and archive.");
}
