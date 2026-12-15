import type { Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { requirePortalAccess } from "@server/services/portals/policy";

export const accountAlertType = "NICE_JOBS_ACCOUNT_MESSAGE";
export const accountAlertPrefix = "nicejobs-account-message:";

// The recipient is the signed-in account, independent of any employment assignment.
export function accountMessageWhere(userId:string, divisionId:string, companyId:string, now:Date): Prisma.NiceJobsKnowledgeVersionWhereInput {
  return {
    recipientUserId:userId, audience:"REGISTERED_USER", organizationId:divisionId, content:{companyId,kind:"COMMUNICATION"},
    visibility:"WORKER", current:true, status:"PUBLISHED", publishedAt:{lte:now},
    AND:[{OR:[{effectiveAt:null},{effectiveAt:{lte:now}}]}, {OR:[{expiresAt:null},{expiresAt:{gt:now}}]}],
  };
}

export async function accountMessages(userId:string, id?:string, cursor?:string) {
  return prisma.$transaction(async db => {
    const scope = await requirePortalAccess(db,userId,"jobs");
    await scope.ctx.requireAccess("notification.read",{organizationId:scope.divisionId});
    const rows = await db.niceJobsKnowledgeVersion.findMany({
      where:{...accountMessageWhere(userId,scope.divisionId,scope.companyId,new Date()), ...(id && {id})},
      select:{id:true,title:true,summary:true,publishedAt:true,requiredAck:true,recipientAcknowledgedAt:true,
        ...(id && {body:true,purpose:true,communicationTemplate:{select:{body:true}}})},
      orderBy:[{publishedAt:"desc"},{id:"desc"}], take:id ? 1 : 21,
      ...(!id && cursor && {cursor:{id:cursor},skip:1}),
    });
    return {rows:rows.slice(0,20),next:rows.length>20 ? rows[19].id : undefined};
  });
}
