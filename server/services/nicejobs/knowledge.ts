import { createHash } from "node:crypto";
import { customerMaterial } from "./customer-material";
import { PrismaClient, type Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError, createNiceJobsAccessContext, type AgentConstraint } from "@server/services/authorization/engine";
import { operationalEvent, notify } from "@server/services/domain/operational-events";
import { resolveResource } from "@server/services/domain/operations-scope";
import { unavailableAttachments, type PrivateAttachmentResolver } from "@server/services/communications/providers";
import { createEmployeeService } from "./employee";
import { NiceJobsError } from "./input";
import { knowledgeCommand, knowledgePayload, knowledgeQuery } from "./knowledge-input";
import { availableRecipientGroups, recipientScopes } from "./recipient-groups";
import { knowledgeSummary, workerKnowledgeWhere, type KnowledgeKind } from "./knowledge-access";
import { registeredParticipantWhere } from "./registration-directory";
import { accountAlertPrefix, accountAlertType, accountMessageWhere } from "./account-messages";
import { createContentFiles } from "./content-files";
import type { r2ContentStorage } from "./r2-storage";
type DB=Prisma.TransactionClient;
const include={content:true,recipientGroup:{select:{name:true,divisionIds:true,archivedAt:true}},steps:{orderBy:{order:"asc" as const}},communicationTemplate:true} satisfies Prisma.NiceJobsKnowledgeVersionInclude;
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function createKnowledgeService(client:PrismaClient=prisma,now:()=>Date=()=>new Date(),attachments:PrivateAttachmentResolver=unavailableAttachments,storage?:ReturnType<typeof r2ContentStorage>) {
  const files = createContentFiles(client,storage);
  const employee=createEmployeeService(client,now,attachments).internal;
  type Boundary=Awaited<ReturnType<typeof employee.boundary>>;
  async function load(db:DB,b:Boundary,id:string) {const v=await db.niceJobsKnowledgeVersion.findFirst({where:{id,content:{companyId:b.company.id}},include});if(!v)throw new AccessError("Content unavailable");return v;}
  async function manage(b:Boundary,org:string,cap="nicejobs.knowledge.manage") {if(org!==b.company.id&&!b.ctx.nodes.some(n=>n.id===org&&n.parentId===b.company.id&&n.status==="ACTIVE"))throw new AccessError("Content scope unavailable");await b.ctx.requireAccess("nicejobs.knowledge.read",{organizationId:org});await b.ctx.requireAccess(cap,{organizationId:org});}
  async function validate(db:DB,b:Boundary,kind:KnowledgeKind,p:ReturnType<typeof knowledgePayload.parse>) {
    await manage(b,p.organizationId);
    if(p.resourceType==="CUSTOMER_MATERIAL" && (kind!=="RESOURCE" || p.visibility!=="WORKER")) throw new NiceJobsError("Customer materials must be worker-visible resources");
    if (p.audience === "RECIPIENT_GROUP") {
      const group = await db.niceJobsRecipientGroup.findFirst({ where: { id: p.recipientGroupId, companyId: b.company.id, organizationId: p.organizationId, archivedAt: null } });
      const allowed = recipientScopes(b).divisions;
      if (kind !== "COMMUNICATION" || !group || !group.divisionIds.every(id => allowed.includes(id)))
        throw new NiceJobsError("Choose an available recipient group.");
    } else if ((p.audience==="COMPANY")!==(p.organizationId===b.company.id))throw new NiceJobsError("Company audience must use company scope; other audiences need an actual division");
    if (p.audience === "REGISTERED_USER") {
      if (kind !== "COMMUNICATION" || p.organizationId !== b.product.divisionId || p.relatedVersionId) throw new NiceJobsError("Choose a registered participant in the registration division.");
      await b.ctx.requireAccess("nicejobs.application.read",{organizationId:p.organizationId});
      await b.ctx.requireAccess("nicejobs.management.review",{organizationId:p.organizationId});
      const account = await db.user.findFirst({where:{id:p.recipientUserId,...registeredParticipantWhere(p.organizationId)},select:{id:true}});
      if (!account) throw new AccessError("Registered participant unavailable");
    }
    if(kind==="SOP"&&(!p.steps.length||!p.purpose)||kind!=="SOP"&&p.steps.length)throw new NiceJobsError("SOP purpose and structured steps are required only for SOPs");
    if(kind==="RESOURCE"&&(!p.resourceType||[p.body,p.url,p.privateReference].filter(Boolean).length!==1)||kind!=="RESOURCE"&&(p.resourceType||p.url||p.privateReference))throw new NiceJobsError("A resource needs exactly one text, HTTPS link or private reference");
    if(kind==="COMMUNICATION"&&(!p.body||!p.communicationType)||kind!=="COMMUNICATION"&&p.communicationType)throw new NiceJobsError("Communication type and body required only for messages");
    if(kind==="SOP"&&p.body)throw new NiceJobsError("Use structured SOP steps");
    if(p.jobId||p.jobVersionId){const j=p.jobId?await db.niceJobsTemplate.findUnique({where:{id:p.jobId}}):(await db.niceJobsVersion.findUnique({where:{id:p.jobVersionId},include:{template:true,areas:true}}))?.template;if(!j||j.companyId!==b.company.id||j.productId!==b.product.id)throw new AccessError("Job target unavailable");if(p.jobVersionId&&!await db.niceJobsVersion.findFirst({where:{id:p.jobVersionId,publishedAt:{not:null},areas:{some:{divisionId:p.organizationId}}}}))throw new AccessError("Published pinned job target required");}
    if (kind === "COMMUNICATION" && p.jobId && !await db.niceJobsVersion.findFirst({
      where:{templateId:p.jobId, publishedAt:{not:null}, areas:{some:{divisionId:p.organizationId}}}, select:{id:true},
    })) throw new AccessError("Choose a published job in the selected division.");
    if(p.assignmentId){const a=await db.niceJobsAssignment.findUnique({where:{id:p.assignmentId},include:employee.assignmentInclude});if(!a||a.divisionId!==p.organizationId)throw new AccessError("Worker target unavailable");await employee.active(db,b,a);await b.ctx.requireAccess("nicejobs.workspace.read",{organizationId:a.divisionId});await b.ctx.requireAccess("person.read",{organizationId:a.divisionId});}
    if(p.managerId){await employee.member(db,b,p.managerId,p.organizationId);await b.ctx.requireAccess("person.read",{organizationId:p.organizationId});}
    if(p.privateReference) {
      if (/^[a-f0-9-]{36}$/i.test(p.privateReference)) await files.authorizeIn(db,b.userId,p.organizationId,p.privateReference,p.resourceType);
      else { if(p.resourceType==="CUSTOMER_MATERIAL") throw new NiceJobsError("Customer files require a validated library upload"); await attachments.authorize(b.userId,p.organizationId,p.privateReference); }
    }
    for(const s of p.steps){if(s.resourceVersionId){const r=await load(db,b,s.resourceVersionId);await manage(b,r.organizationId,"nicejobs.knowledge.read");if(r.content.kind!=="RESOURCE"||!r.publishedAt||r.status==="DRAFT"||r.organizationId!==p.organizationId&&r.organizationId!==b.company.id)throw new AccessError("Published scoped resource required");}if(s.taskId){const t=await resolveResource(db,b.ctx,"TASK",s.taskId);if(t.organizationId!==p.organizationId)throw new AccessError("Task scope mismatch");}}
    if(p.relatedVersionId){const r=await load(db,b,p.relatedVersionId);await manage(b,r.organizationId,"nicejobs.knowledge.read");if(kind!=="COMMUNICATION"||r.content.kind!=="SOP"||!r.publishedAt||r.organizationId!==p.organizationId&&r.organizationId!==b.company.id)throw new AccessError("Published scoped SOP reference required");}
  }
  function data(p:ReturnType<typeof knowledgePayload.parse>) {const {steps,...rest}=p;return {values:{...rest,recipientUserId:p.recipientUserId??null,recipientGroupId:p.recipientGroupId??null,jobId:p.jobId??null,jobVersionId:p.jobVersionId??null,assignmentId:p.assignmentId??null,managerId:p.managerId??null,body:p.body??null,url:p.url??null,privateReference:p.privateReference??null,resourceType:p.resourceType??null,communicationType:p.communicationType??null,relatedVersionId:p.relatedVersionId??null,effectiveAt:p.effectiveAt?new Date(p.effectiveAt):null,reviewAt:p.reviewAt?new Date(p.reviewAt):null,expiresAt:p.expiresAt?new Date(p.expiresAt):null},steps:steps.map((s,order)=>({...s,order}))};}
  async function workerVersion(db:DB,b:Boundary,id:string,assignmentId?:string) {const a=await employee.own(db,b,assignmentId),v=await load(db,b,id);const where=workerKnowledgeWhere(b.ctx,a,b.company.id,v.content.kind as KnowledgeKind,now(),false);if(!await db.niceJobsKnowledgeVersion.findFirst({where:{AND:[where,{id}]},select:{id:true}}))throw new AccessError("Content unavailable");return {a,v};}
  async function mutate(userId:string,raw:unknown) {
    const c=knowledgeCommand.parse(raw),fingerprint=hash(c),reference="nicejobs.knowledge:"+userId+":"+c.idempotencyKey;
    return client.$transaction(async db=>{
      const b=await employee.boundary(db,userId);
      let v="versionId"in c?await load(db,b,c.versionId):null;
      const receipt=["READ","ACK","INBOX_ARCHIVE"].includes(c.operation);
      const accountReceipt = receipt && v?.audience === "REGISTERED_USER";
      const own=receipt && !accountReceipt?await workerVersion(db,b,("versionId" in c ? c.versionId : ""), "assignmentId" in c ? c.assignmentId : undefined):null;
      if(!receipt){await manage(b,v?.organizationId??(c.operation==="CREATE"?c.payload.organizationId:b.company.id),c.operation==="REVIEW"?"nicejobs.knowledge.review":c.operation==="PUBLISH"?"nicejobs.knowledge.publish":"nicejobs.knowledge.manage");}
      else if (accountReceipt) {
        if (c.operation !== "ACK" || c.assignmentId || !v!.requiredAck) throw new AccessError("Account message action unavailable");
        await b.ctx.requireAccess("notification.read",{organizationId:v!.organizationId});
        if (!await db.niceJobsKnowledgeVersion.findFirst({where:{id:v!.id,...accountMessageWhere(userId,b.product.divisionId!,b.company.id,now())},select:{id:true}})) throw new AccessError("Account message unavailable");
      } else if(c.operation!=="READ")await b.ctx.requireAccess("nicejobs.knowledge.ack",{organizationId:own!.a.divisionId});
      const prior=await db.operationalEvent.findUnique({where:{reference}});
      if(prior){if(JSON.parse(prior.metadata??"{}").fingerprint!==fingerprint)throw new NiceJobsError("Content replay mismatch");return {id:prior.entityId};}
      if(v&&"revision"in c&&v.revision!==c.revision)throw new NiceJobsError("Content changed; refresh before saving");
      const groupId = c.operation === "CREATE" || c.operation === "EDIT" ? c.payload.recipientGroupId :
        ["SUBMIT", "SCHEDULE", "PUBLISH"].includes(c.operation) ? v?.recipientGroupId : null;
      if (groupId) {
        const active = await db.$queryRaw<{id:string}[]>`SELECT id FROM "NiceJobsRecipientGroup"
          WHERE id = ${groupId} AND "companyId" = ${b.company.id} AND "archivedAt" IS NULL FOR SHARE`;
        if (!active.length) throw new NiceJobsError("Choose an available recipient group before continuing.");
      }
      if(v?.privateReference && /^[a-f0-9-]{36}$/i.test(v.privateReference) && ["SUBMIT","PUBLISH"].includes(c.operation)) {
        const file = await files.authorizeIn(db,userId,v.organizationId,v.privateReference,v.resourceType ?? undefined,c.operation === "SUBMIT");
        if (!v.summary.trim()) throw new NiceJobsError("Add a description before reviewing uploaded content");
        if (["AUDIO","VIDEO"].includes(file.mediaType) && !v.transcript.trim()) throw new NiceJobsError("Add a transcript before reviewing audio or video");
        if (file.mediaType === "IMAGE" && !v.captions.trim()) throw new NiceJobsError("Add an image caption before reviewing this content");
      }
      let id=v?.id;
      if(c.operation==="CREATE"){await validate(db,b,c.kind,c.payload);const p=data(c.payload),root=await db.niceJobsKnowledge.create({data:{companyId:b.company.id,kind:c.kind,createdByUserId:userId}});v=await db.niceJobsKnowledgeVersion.create({data:{contentId:root.id,number:1,ownerUserId:userId,...p.values,steps:{create:p.steps}},include});id=v.id;}
      else if (accountReceipt) {
        await db.niceJobsKnowledgeVersion.updateMany({where:{id:v!.id,...accountMessageWhere(userId,b.product.divisionId!,b.company.id,now()),recipientAcknowledgedAt:null},data:{recipientAcknowledgedAt:now()}});
      } else if(receipt){
        v=own!.v;if(c.operation==="ACK"&&!v.requiredAck)throw new NiceJobsError("Acknowledgement is not configured");if(c.operation==="INBOX_ARCHIVE"&&(v.content.kind!=="COMMUNICATION"||v.requiredAck&&!await db.niceJobsKnowledgeReceipt.findFirst({where:{versionId:v.id,assignmentId:own!.a.id,acknowledgedAt:{not:null}}})))throw new NiceJobsError("Required acknowledgement must be completed before inbox archive");
        const stamp=c.operation==="READ"?{readAt:now()}:c.operation==="ACK"?{readAt:now(),acknowledgedAt:now(),evidenceReference:c.evidenceReference??null}:{archivedAt:now()};const existing=await db.niceJobsKnowledgeReceipt.findUnique({where:{versionId_assignmentId:{versionId:v.id,assignmentId:own!.a.id}}});
        if(existing&&(c.operation==="READ"&&existing.readAt||c.operation==="ACK"&&existing.acknowledgedAt||c.operation==="INBOX_ARCHIVE"&&existing.archivedAt))return {id:v.id};
        await db.niceJobsKnowledgeReceipt.upsert({where:{versionId_assignmentId:{versionId:v.id,assignmentId:own!.a.id}},create:{versionId:v.id,assignmentId:own!.a.id,actorUserId:userId,...stamp},update:{actorUserId:userId,...stamp}});
      } else if(c.operation==="EDIT") {if(v!.status!=="DRAFT")throw new NiceJobsError("Only drafts may be edited");await validate(db,b,v!.content.kind as KnowledgeKind,c.payload);const p=data(c.payload);await db.niceJobsSopStep.deleteMany({where:{versionId:v!.id}});await db.niceJobsKnowledgeVersion.update({where:{id:v!.id,revision:c.revision},data:{...p.values,revision:{increment:1},reviewedAt:null,reviewedByUserId:null,steps:{create:p.steps}}});}
      else if(c.operation==="NEW_VERSION") {if(!v!.publishedAt||v!.content.kind==="COMMUNICATION")throw new NiceJobsError("Published SOP/resource required; message corrections use a new communication");const latest=await db.niceJobsKnowledgeVersion.findFirstOrThrow({where:{contentId:v!.contentId},orderBy:{number:"desc"}});if(latest.id!==v!.id||!latest.publishedAt)throw new NiceJobsError("Use the latest published version");const {id:_id,content:_content,recipientGroup:_group,steps,communicationTemplate:_template,createdAt:_created,updatedAt:_updated,...copy}=v!;void _id;void _group;void _content;void _template;void _created;void _updated;v=await db.niceJobsKnowledgeVersion.create({data:{...copy,number:latest.number+1,revision:0,status:"DRAFT",current:false,ownerUserId:userId,reviewedByUserId:null,reviewedAt:null,publishedAt:null,scheduledAt:null,communicationTemplateId:null,steps:{create:steps.map(({id:_stepId,versionId:_versionId,...s})=>{void _stepId;void _versionId;return s;})}},include});id=v.id;}
      else if(c.operation==="LINK") {if(v!.content.kind!=="SOP"||!v!.publishedAt)throw new NiceJobsError("Published SOP required");const org=await workScope(db,b,c.resourceType,c.resourceId);if(org!==v!.organizationId&&v!.organizationId!==b.company.id)throw new AccessError("Work scope mismatch");const field=c.resourceType==="TASK"?"taskId":c.resourceType==="LEAD"?"leadId":"followupId";if(!await db.niceJobsKnowledgeWorkLink.findFirst({where:{versionId:v!.id,[field]:c.resourceId}}))await db.niceJobsKnowledgeWorkLink.create({data:{versionId:v!.id,[field]:c.resourceId}});}
      else if (c.operation === "NOTIFY" && v) {
        if (v.status !== "PUBLISHED" || !v.current || v.visibility !== "WORKER" || v.expiresAt && v.expiresAt <= now())
          throw new NiceJobsError("Choose a current, published version visible to participants.");
        await b.ctx.requireAccess("notification.generate", {organizationId:v.organizationId});
        for (const assignmentId of new Set(c.assignmentIds)) {
          const assignment = await db.niceJobsAssignment.findUnique({where:{id:assignmentId},include:employee.assignmentInclude});
          if (!assignment) throw new AccessError("Recipient unavailable");
          await employee.active(db,b,assignment);
          await b.ctx.requireAccess("nicejobs.workspace.read", {organizationId:assignment.divisionId});
          const accounts = await db.user.findMany({where:{personId:assignment.profile.personId,status:"ACTIVE"},select:{id:true},take:26});
          if (accounts.length > 25) throw new NiceJobsError("Recipient account limit exceeded");
          let reachable = false;
          for (const account of accounts) {
            const recipient = await employee.boundary(db,account.id);
            const audience = workerKnowledgeWhere(recipient.ctx,assignment,b.company.id,v.content.kind as KnowledgeKind,now());
            if (!await db.niceJobsKnowledgeVersion.findFirst({where:{AND:[audience,{id:v.id}]},select:{id:true}})) continue;
            const deliveryOrg = v.recipientGroupId
              ? (await resolveResource(db, recipient.ctx, "NICE_JOBS_KNOWLEDGE", v.id)).organizationId : v.organizationId;
            if (!(await recipient.ctx.decide("notification.read",{organizationId:deliveryOrg})).allowed) continue;
            if (v.recipientGroupId) await b.ctx.requireAccess("notification.generate", {organizationId:deliveryOrg});
            await notify(db,userId,account.id,{organizationId:deliveryOrg,resourceType:"NICE_JOBS_KNOWLEDGE",resourceId:v.id},
              "NICE_JOBS_CONTENT",v.title,"New authorized "+v.content.kind.toLowerCase()+" version "+v.number,reference+":"+account.id,v.priority,v.expiresAt);
            reachable = true;
          }
          if (!reachable) throw new NiceJobsError("A selected participant cannot receive this update. Check their audience and in-app notification access.");
        }
      }
      else {const changes:Prisma.NiceJobsKnowledgeVersionUpdateInput={revision:{increment:1}};
        if(c.operation==="SUBMIT"){if(v!.status!=="DRAFT")throw new NiceJobsError("Draft required");changes.status="IN_REVIEW";}
        else if(c.operation==="REVIEW"){const owner=await db.user.findUniqueOrThrow({where:{id:v!.ownerUserId},select:{personId:true}});if(owner.personId===b.personId)throw new AccessError("Independent person review required");if(v!.status!=="IN_REVIEW"||v!.ownerUserId===userId||!c.reason)throw new NiceJobsError("Independent review with reason required");changes.reviewedByUserId=userId;changes.reviewedAt=now();}
        else if(c.operation==="SCHEDULE"){if(v!.content.kind!=="COMMUNICATION"||v!.status!=="IN_REVIEW"||new Date(c.scheduledAt)<=now()||v!.expiresAt&&v!.expiresAt<=new Date(c.scheduledAt))throw new NiceJobsError("Reviewed message and future schedule required");await reviewed(db,b,v!);changes.status="SCHEDULED";changes.scheduledAt=new Date(c.scheduledAt);}
        else if(c.operation==="PUBLISH"){if(!["IN_REVIEW","SCHEDULED"].includes(v!.status)||v!.scheduledAt&&v!.scheduledAt>now()||v!.effectiveAt&&v!.effectiveAt>now()||v!.expiresAt&&v!.expiresAt<=now())throw new NiceJobsError("Reviewed, due and unexpired content required");await reviewed(db,b,v!);if(v!.privateReference) { if (/^[a-f0-9-]{36}$/i.test(v!.privateReference)) await files.authorizeIn(db,userId,v!.organizationId,v!.privateReference,v!.resourceType ?? undefined,false); else await attachments.authorize(userId,v!.organizationId,v!.privateReference); }await db.niceJobsKnowledgeVersion.updateMany({where:{contentId:v!.contentId,current:true},data:{current:false}});changes.status="PUBLISHED";changes.current=true;changes.publishedAt=now();if(v!.content.kind==="COMMUNICATION"){const template=await db.communicationTemplate.create({data:{organizationId:v!.organizationId,ownerPersonId:b.personId,key:"NJ_"+v!.id.toUpperCase(),version:v!.number,name:v!.title,purpose:v!.purpose||v!.communicationType!,channel:"IN_APP",subject:v!.title,body:v!.body!,variables:"[]"}});changes.communicationTemplate={connect:{id:template.id}};changes.body=null;}}
        else if(c.operation==="ARCHIVE"){if(v!.status==="ARCHIVED"||!c.reason)throw new NiceJobsError("Archive reason required");changes.status="ARCHIVED";changes.current=false;}
        await db.niceJobsKnowledgeVersion.update({where:{id:v!.id,revision:("revision" in c ? c.revision : -1)},data:changes});
        if (c.operation === "PUBLISH" && v!.recipientUserId && v!.visibility === "WORKER") {
          const scope = {organizationId:v!.organizationId};
          const recipient = await createNiceJobsAccessContext(v!.recipientUserId, db, undefined, scope);
          if ((await b.ctx.decide("notification.generate",scope)).allowed && recipient.active &&
              (await recipient.decide("notification.read",scope)).allowed && (await recipient.decide("organization.read",scope)).allowed) {
            await notify(db,userId,v!.recipientUserId,{...scope,resourceType:"ORGANIZATION",resourceId:scope.organizationId},
              accountAlertType,"New account message","Open your account inbox to read this message.",accountAlertPrefix+v!.id,v!.priority,v!.expiresAt);
          }
        }
      }
      await operationalEvent(db,{actorUserId:userId,actorPersonId:b.personId,organizationId:v!.organizationId,action:"nicejobs.knowledge."+c.operation.toLowerCase(),entityType:"NiceJobsKnowledgeVersion",entityId:id!,result:"SUCCESS",reference,metadata:{fingerprint,kind:v!.content.kind,...("reason"in c&&c.reason?{reason:c.reason}:{})}});return {id:id!};
    });
  }
  async function reviewed(db:DB,b:Boundary,v:Prisma.NiceJobsKnowledgeVersionGetPayload<{include:typeof include}>) {if(!v.reviewedByUserId||!v.reviewedAt||v.reviewedByUserId===v.ownerUserId)throw new NiceJobsError("Independent review required");const owner=await db.user.findUniqueOrThrow({where:{id:v.ownerUserId},select:{personId:true}});const ctx=await createNiceJobsAccessContext(v.reviewedByUserId,db,undefined,{organizationId:b.company.id});if(!ctx.active||ctx.user?.personId===b.personId||ctx.user?.personId===owner.personId)throw new AccessError("Independent active publisher required");await ctx.requireAccess("nicejobs.knowledge.review",{organizationId:v.organizationId});}
  async function workScope(db:DB,b:Boundary,type:string,id:string) {if(type==="TASK")return (await resolveResource(db,b.ctx,"TASK",id)).organizationId;const l=type==="FOLLOWUP"?(await db.niceJobsLeadFollowup.findUnique({where:{id},select:{leadId:true}}))?.leadId:id;if(!l)throw new AccessError("Work unavailable");return (await resolveResource(db,b.ctx,"NICE_JOBS_LEAD",l)).organizationId;}
  async function list(userId:string,raw:unknown,constraint?:AgentConstraint) {const q=knowledgeQuery.parse(raw);return client.$transaction(async db=>{const b=await employee.boundary(db,userId,constraint);let where:Prisma.NiceJobsKnowledgeVersionWhereInput;let assignmentId:string|undefined;if(q.management){if(constraint)throw new AccessError("Worker agent cannot manage content");const orgs=b.ctx.organizationIds("nicejobs.knowledge.read").filter(id=>id===b.company.id||b.ctx.nodes.some(n=>n.id===id&&n.parentId===b.company.id));if(!orgs.length)throw new AccessError("Content management unavailable");where={content:{companyId:b.company.id,kind:q.kind},organizationId:{in:orgs},...(q.status==="EXPIRED"?{status:"PUBLISHED",expiresAt:{lte:now()}}:q.status==="PUBLISHED"?{status:"PUBLISHED",OR:[{expiresAt:null},{expiresAt:{gt:now()}}]}:q.status?{status:q.status}:{})};}else{const a=await employee.own(db,b,q.assignmentId);assignmentId=a.id;where=workerKnowledgeWhere(b.ctx,a,b.company.id,q.kind,now());if(!(where.organizationId as {in:string[]}).in.length)throw new AccessError("Content source is not authorized");}
    const inbox = q.management && q.kind === "COMMUNICATION";
    const rows = await db.niceJobsKnowledgeVersion.findMany({
      where: { AND: [
        where,
        ...(q.organizationId ? [{ organizationId: q.organizationId }] : []),
        ...(q.search ? [{ OR: [{ title: { contains: q.search } }, { summary: { contains: q.search } },
          ...(inbox ? [{ body: { contains: q.search } }, { communicationTemplate: { is: { body: { contains: q.search } } } }] : [])] }] : []),
        ...(!inbox && q.after ? [{ id: { gt: q.after } }] : []),
        ...(q.resourceType ? [{ resourceType: q.resourceType }] : []), ...(q.priority ? [{ priority: q.priority }] : []),
        ...(q.required ? [{ requiredAck: true }] : []),
        ...(!q.management && q.kind === "COMMUNICATION" ? [{ receipts: { none: { assignmentId, archivedAt: { not: null } } } }] : []),
        ...(q.unread && !q.management ? [{ receipts: { none: { assignmentId, readAt: { not: null } } } }] : []),
      ] },
      select: { ...knowledgeSummary,
        ...(inbox && { body: true, visibility: true, communicationTemplate: { select: { body: true } } }),
        receipts: { where: assignmentId ? { assignmentId } : { id: "__not_requested__" }, select: { readAt: true, acknowledgedAt: true, archivedAt: true }, take: 1 },
      },
      ...(inbox && q.after ? { cursor: { id: q.after }, skip: 1 } : {}),
      orderBy: inbox ? [{ updatedAt: "desc" }, { id: "desc" }] : { id: "asc" }, take: q.limit + 1,
    });
    const records = rows.slice(0, q.limit).map(({ body, communicationTemplate, visibility, ...record }) => ({
      ...record,
      ...(inbox && { preview: (record.summary || communicationTemplate?.body || body || "").replace(/\s+/g, " ").trim().slice(0, 180), visibility }),
      status: record.status === "PUBLISHED" && record.expiresAt && record.expiresAt <= now() ? "EXPIRED" : record.status,
    }));
    return { records, nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null, timezone: b.timezone, canManage: !!b.ctx.organizationIds("nicejobs.knowledge.manage").length };
  });}
  async function detail(userId:string,id:string,management=false,constraint?:AgentConstraint,receiptAfter?:string,assignmentId?:string) {return client.$transaction(async db=>{const b=await employee.boundary(db,userId,constraint),v=await load(db,b,id);let a:Awaited<ReturnType<typeof employee.own>>|null=null;if(management){if(constraint)throw new AccessError("Worker agent cannot manage content");await manage(b,v.organizationId,"nicejobs.knowledge.read");}else a=(await workerVersion(db,b,id,assignmentId)).a;
    const resourceIds=v.steps.flatMap(s=>s.resourceVersionId?[s.resourceVersionId]:[]),taskIds=v.steps.flatMap(s=>s.taskId?[s.taskId]:[]);
    const resources=await db.niceJobsKnowledgeVersion.findMany({where:{AND:[management?{organizationId:{in:b.ctx.organizationIds("nicejobs.knowledge.read")},content:{companyId:b.company.id,kind:"RESOURCE"}}:workerKnowledgeWhere(b.ctx,a!,b.company.id,"RESOURCE",now(),false),{id:{in:resourceIds}}]},select:{id:true,title:true},take:30});
    const tasks=await db.task.findMany({where:{AND:[management?{organizationId:{in:b.ctx.organizationIds("task.read")}}:employee.taskWhere(b,a!),{id:{in:taskIds}}]},select:{id:true,title:true},take:30});
    const related=v.relatedVersionId?await db.niceJobsKnowledgeVersion.findFirst({where:{AND:[management?{organizationId:{in:b.ctx.organizationIds("nicejobs.knowledge.read")},content:{companyId:b.company.id}}:workerKnowledgeWhere(b.ctx,a!,b.company.id,"SOP",now(),false),{id:v.relatedVersionId}]},select:{id:true,title:true,number:true}}):null;
    const canReadReceipts=!!a||(await b.ctx.decide("person.read",{organizationId:v.organizationId})).allowed;
    const receipts=await db.niceJobsKnowledgeReceipt.findMany({where:{versionId:id,...(a?{assignmentId:a.id}:canReadReceipts?{}:{id:"__not_authorized__"}),...(receiptAfter?{id:{gt:receiptAfter}}:{})},select:{id:true,assignmentId:true,assignment:{select:{profile:{select:{person:{select:{displayName:true}}}}}},readAt:true,acknowledgedAt:true,archivedAt:true},orderBy:{id:"asc"},take:26});
    const relatedSops=v.content.kind==="RESOURCE"?await db.niceJobsKnowledgeVersion.findMany({where:{AND:[management?{organizationId:{in:b.ctx.organizationIds("nicejobs.knowledge.read")},content:{companyId:b.company.id,kind:"SOP"},publishedAt:{not:null}}:workerKnowledgeWhere(b.ctx,a!,b.company.id,"SOP",now(),false),{steps:{some:{resourceVersionId:id}}}]},select:{id:true,title:true,number:true},orderBy:{id:"asc"},take:25}):[];
    const relatedJob=v.jobId?await db.niceJobsTemplate.findFirst({where:{id:v.jobId,companyId:b.company.id},select:{code:true}}):null;
    const relatedJobVersion=v.jobVersionId?await db.niceJobsVersion.findFirst({where:{id:v.jobVersionId,template:{companyId:b.company.id}},select:{title:true,number:true}}):null;
    const versions=management?await db.niceJobsKnowledgeVersion.findMany({where:{contentId:v.contentId,organizationId:{in:b.ctx.organizationIds("nicejobs.knowledge.read")}},select:{id:true,number:true,status:true},orderBy:{number:"desc"},take:25}):[];
    const file = v.privateReference && /^[a-f0-9-]{36}$/i.test(v.privateReference) ? await db.niceJobsContentFile.findFirst({where:{id:v.privateReference,companyId:b.company.id,organizationId:v.organizationId},select:{filename:true,mime:true,bytes:true,mediaType:true}}) : null;
    const canManage = management && (await b.ctx.decide("nicejobs.knowledge.manage", {organizationId:v.organizationId})).allowed;
    const identities = management && ["IN_REVIEW","SCHEDULED"].includes(v.status) ? await db.user.findMany({
      where:{id:{in:[v.ownerUserId,...(v.reviewedByUserId?[v.reviewedByUserId]:[])]}},select:{id:true,personId:true}
    }) : [];
    const isOwner = v.ownerUserId === userId || identities.some(u=>u.id===v.ownerUserId && u.personId===b.personId);
    const isReviewer = v.reviewedByUserId === userId || identities.some(u=>u.id===v.reviewedByUserId && u.personId===b.personId);
    const accountTarget = management && v.recipientUserId &&
      ["nicejobs.application.read","nicejobs.management.review"].every(key=>b.ctx.organizationIds(key).includes(v.organizationId))
      ? await db.user.findUnique({where:{id:v.recipientUserId},select:{email:true,person:{select:{displayName:true,niceJobsId:true}}}}) : null;
    const registeredRecipient = accountTarget?.person?.displayName ? accountTarget.person.displayName+" · "+(accountTarget.person.niceJobsId ?? accountTarget.email) : accountTarget?.email;
    const canNotify = !v.recipientUserId && canManage && v.status === "PUBLISHED" && v.current && v.visibility === "WORKER" && (!v.expiresAt || v.expiresAt > now()) && (await b.ctx.decide("notification.generate", {organizationId:v.organizationId})).allowed;
    return {file,registeredRecipient,canNotify,isReviewer,customerMaterial: a || canManage ? customerMaterial(v, now()) : null, version:{...v,recipientGroup:management ? v.recipientGroup : undefined,status:v.status==="PUBLISHED"&&v.expiresAt&&v.expiresAt<=now()?"EXPIRED":v.status,privateReference:management?v.privateReference:undefined,communicationTemplate:undefined,body:v.communicationTemplate?.body??v.body,relatedVersionId:undefined,related,steps:v.steps.map(s=>({...s,resourceVersionId:undefined,taskId:undefined,resource:resources.find(r=>r.id===s.resourceVersionId)??null,task:tasks.find(t=>t.id===s.taskId)??null}))},receipts:receipts.slice(0,25),receiptsTruncated:receipts.length>25,receiptNextCursor:receipts.length>25?receipts[24].id:null,canReadReceipts,relatedSops,relatedJob,relatedJobVersion,versions,timezone:b.timezone,privateStorage:v.privateReference?file && files.storage.configured?"CONFIGURED":"NOT_CONFIGURED":"NOT_REQUIRED",canAck:!!a&&(await b.ctx.decide("nicejobs.knowledge.ack",{organizationId:a.divisionId})).allowed,canManage,canReview:management&&(await b.ctx.decide("nicejobs.knowledge.review",{organizationId:v.organizationId})).allowed&&!isOwner,canPublish:management&&(await b.ctx.decide("nicejobs.knowledge.publish",{organizationId:v.organizationId})).allowed};});}
  async function forWork(userId:string,type:"TASK"|"LEAD"|"FOLLOWUP",id:string) {return client.$transaction(async db=>{const b=await employee.boundary(db,userId),a=await employee.own(db,b);if(type==="TASK"){if(!await db.task.findFirst({where:{AND:[employee.taskWhere(b,a),{id}]},select:{id:true}}))throw new AccessError("Work unavailable");}else{const l=type==="LEAD"?id:(await db.niceJobsLeadFollowup.findUnique({where:{id,workerAssignmentId:a.id,status:"SCHEDULED"},select:{leadId:true}}))?.leadId;if(!l)throw new AccessError("Work unavailable");await resolveResource(db,b.ctx,"NICE_JOBS_LEAD",l);if(!await db.niceJobsLead.findFirst({where:{id:l,currentWorkerAssignmentId:a.id},select:{id:true}}))throw new AccessError("Work unavailable");}const field=type==="TASK"?"taskId":type==="LEAD"?"leadId":"followupId";return db.niceJobsKnowledgeVersion.findMany({where:{AND:[workerKnowledgeWhere(b.ctx,a,b.company.id,"SOP",now(),false),{workLinks:{some:{[field]:id}}}]},select:knowledgeSummary,orderBy:{id:"asc"},take:25});});}
  async function options(userId:string, messageEditor = false){return client.$transaction(async db=>{
    const b=await employee.boundary(db,userId),orgs=b.ctx.organizationIds("nicejobs.knowledge.manage").filter(id=>b.ctx.organizationIds("nicejobs.knowledge.read").includes(id)&&(id===b.company.id||b.ctx.nodes.some(n=>n.id===id&&n.parentId===b.company.id&&n.status==="ACTIVE")));
    const workforceOrgs=orgs.filter(id=>b.ctx.organizationIds("nicejobs.workspace.read").includes(id)&&b.ctx.organizationIds("person.read").includes(id));
    // A composer must be able to address people beyond the first page of the admin directory.
    const pickerLimit = messageEditor ? undefined : 50;
    const workers = await db.niceJobsAssignment.findMany({
      where:{
        divisionId:{in:workforceOrgs}, profile:{companyId:b.company.id,person:{status:"ACTIVE"}},
        version:{template:{companyId:b.company.id,productId:b.product.id}},
        status:"ACTIVE", lifecycle:"ACTIVE", activatedAt:{not:null}, startDate:{lte:now()},
        AND:[
          {OR:[{endDate:null},{endDate:{gt:now()}}]},
          {OR:[
            {onboarding:{status:"READY"}, readinessReview:{kind:"READINESS",outcome:"READY"}},
            {onboardingId:null,readinessReviewId:null},
          ]},
        ],
      },
      select:{id:true,divisionId:true,versionId:true,managerId:true,version:{select:{templateId:true,title:true}},profile:{select:{person:{select:{displayName:true}}}}},
      take:pickerLimit, orderBy:[{profile:{person:{displayName:"asc"}}},{id:"asc"}],
    });
    const managers = await db.person.findMany({
      where:{status:"ACTIVE",memberships:{some:{organizationId:{in:workforceOrgs},status:"ACTIVE"}}},
      select:{id:true,displayName:true,memberships:{where:{organizationId:{in:workforceOrgs},status:"ACTIVE"},select:{organizationId:true}}},
      take:pickerLimit, orderBy:[{displayName:"asc"},{id:"asc"}],
    });
    const resources=await db.niceJobsKnowledgeVersion.findMany({where:{content:{companyId:b.company.id,kind:"RESOURCE"},organizationId:{in:orgs.filter(id=>b.ctx.organizationIds("nicejobs.knowledge.read").includes(id))},status:"PUBLISHED",current:true},select:{id:true,title:true,number:true},take:50,orderBy:{id:"asc"}});
    const sops=await db.niceJobsKnowledgeVersion.findMany({where:{content:{companyId:b.company.id,kind:"SOP"},organizationId:{in:orgs.filter(id=>b.ctx.organizationIds("nicejobs.knowledge.read").includes(id))},status:"PUBLISHED",current:true},select:{id:true,title:true,number:true},take:50,orderBy:{id:"asc"}});
    const workLeads=await db.niceJobsLead.findMany({where:{companyId:b.company.id,divisionId:{in:orgs.filter(id=>b.ctx.organizationIds("nicejobs.lead.pool.read").includes(id))}},select:{id:true,name:true},take:50,orderBy:{id:"asc"}});
    const workFollowups=await db.niceJobsLeadFollowup.findMany({where:{lead:{companyId:b.company.id,divisionId:{in:orgs.filter(id=>b.ctx.organizationIds("nicejobs.lead.pool.read").includes(id))}}},select:{id:true,purpose:true},take:50,orderBy:{id:"asc"}});
    const tasks=await db.task.findMany({where:{organizationId:{in:orgs.filter(id=>b.ctx.organizationIds("task.read").includes(id))}},select:{id:true,title:true},take:50,orderBy:{id:"asc"}});
    const targetVersions = {areas:{some:{divisionId:{in:orgs}}}, ...(messageEditor && {publishedAt:{not:null}})};
    const areaIds = {where:{divisionId:{in:orgs}}, select:{divisionId:true}};
    const jobs = await db.niceJobsTemplate.findMany({
      where:{companyId:b.company.id,productId:b.product.id,versions:{some:targetVersions}},
      select:{id:true,code:true,versions:{where:targetVersions,orderBy:{number:"desc"},select:{title:true,areas:areaIds}}},
      take:pickerLimit, orderBy:{code:"asc"},
    });
    const jobVersions = await db.niceJobsVersion.findMany({
      where:{template:{companyId:b.company.id,productId:b.product.id},publishedAt:{not:null},areas:{some:{divisionId:{in:orgs}}}},
      select:{id:true,title:true,number:true,areas:areaIds}, take:pickerLimit, orderBy:[{title:"asc"},{number:"desc"}],
    });
    const registrationDivisionId = b.product.divisionId;
    const canSelectRegistered = !!registrationDivisionId && orgs.includes(registrationDivisionId) &&
      ["nicejobs.application.read","nicejobs.management.review"].every(permission => b.ctx.organizationIds(permission).includes(registrationDivisionId));
    const registered = messageEditor && canSelectRegistered ? await db.user.findMany({
      where:registeredParticipantWhere(registrationDivisionId!), select:{id:true,email:true,person:{select:{displayName:true,niceJobsId:true}}},
      orderBy:[{person:{displayName:"asc"}},{id:"asc"}],
    }) : [];
    const groupScope = recipientScopes(b);
    const recipientGroups = await availableRecipientGroups(db,b.company.id,groupScope.divisions,groupScope.companyWide);
    return {registrationDivisionId:canSelectRegistered ? registrationDivisionId : null,
      registered:registered.map(u=>({id:u.id,name:u.person?.displayName ? u.person.displayName+" · "+(u.person.niceJobsId ?? u.email) : u.email})),
      recipientGroups,companyId:b.company.id,organizations:await db.organization.findMany({where:{id:{in:orgs},status:"ACTIVE"},select:{id:true,name:true},orderBy:{name:"asc"},take:pickerLimit}),
      jobs:jobs.map(j=>({id:j.id,name:messageEditor ? j.versions[0].title+" · "+j.code : j.code,
        divisionIds:[...new Set(j.versions.flatMap(v=>v.areas.map(a=>a.divisionId)))]})),
      jobVersions:jobVersions.map(j=>({id:j.id,name:j.title+" / v"+j.number,divisionIds:j.areas.map(a=>a.divisionId)})),workers:workers.map(w=>({id:w.id,name:w.profile.person.displayName+" · "+w.version.title,divisionId:w.divisionId,jobId:w.version.templateId,jobVersionId:w.versionId,managerId:w.managerId})),managers:managers.map(m=>({id:m.id,name:m.displayName,divisionIds:m.memberships.map(link=>link.organizationId)})),resources:resources.map(r=>({id:r.id,name:r.title+" / v"+r.number})),sops:sops.map(r=>({id:r.id,name:r.title+" / v"+r.number})),tasks:tasks.map(t=>({id:t.id,name:t.title})),workLeads:workLeads.map(l=>({id:l.id,name:l.name})),workFollowups:workFollowups.map(f=>({id:f.id,name:f.purpose}))};
  });}
  return {mutate,list,detail,forWork,options};
}
export const knowledgeService=createKnowledgeService();
