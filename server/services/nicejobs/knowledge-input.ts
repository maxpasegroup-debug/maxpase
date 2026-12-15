import { isHttpsResource } from "@server/services/security/urls";
import { plainText } from "@server/services/security/plain-text";
import { z } from "zod";
const id = z.string().trim().min(1).max(120);
const text = plainText(4000, 1);
export const knowledgeKinds = ["SOP", "RESOURCE", "COMMUNICATION"] as const;
export const resourceKinds = ["DOCUMENT", "PDF", "IMAGE", "VIDEO", "AUDIO", "LINK", "TEMPLATE", "CHECKLIST", "REFERENCE", "CUSTOMER_MATERIAL"] as const;
export const knowledgePayload = z.object({
  title: plainText(200, 1), summary: plainText(1000).default(""), purpose: plainText(1000).default(""),
  captions: z.string().trim().max(12000).default(""), transcript: z.string().trim().max(40000).default(""),
  audience: z.enum(["COMPANY", "DIVISION", "JOB", "JOB_VERSION", "ASSIGNMENT", "MANAGER_GROUP", "RECIPIENT_GROUP", "REGISTERED_USER"]), recipientUserId: id.optional(), recipientGroupId: id.optional(), organizationId: id,
  visibility: z.enum(["WORKER", "MANAGEMENT"]).default("WORKER"), jobId: id.optional(), jobVersionId: id.optional(), assignmentId: id.optional(), managerId: id.optional(),
  effectiveAt: z.iso.datetime({ offset: true }).optional(), reviewAt: z.iso.datetime({ offset: true }).optional(), expiresAt: z.iso.datetime({ offset: true }).optional(), requiredAck: z.boolean().default(false),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"), resourceType: z.enum(resourceKinds).optional(),
  body: text.optional(), url: z.url().max(2000).refine(isHttpsResource, "HTTPS link required").optional(), privateReference: id.optional(),
  communicationType: z.enum(["ANNOUNCEMENT", "OPERATIONAL_UPDATE", "SOP_CHANGE", "POLICY_NOTICE", "TRAINING_NOTICE", "MANAGER_INSTRUCTION", "REMINDER", "GENERAL"]).optional(), relatedVersionId: id.optional(),
  steps: z.array(z.object({ title: plainText(200, 1), instruction: text, resourceVersionId: id.optional(), taskId: id.optional(), checklist: plainText(1000).optional(), warning: plainText(1000).optional(), escalation: plainText(1000).optional() }).strict()).max(30).default([])
}).strict().superRefine((p,c) => {
  for (const [field,required] of [["recipientUserId",p.audience === "REGISTERED_USER"],["recipientGroupId",p.audience === "RECIPIENT_GROUP"],["jobId",p.audience === "JOB"],["jobVersionId",p.audience === "JOB_VERSION"],["assignmentId",p.audience === "ASSIGNMENT"],["managerId",p.audience === "MANAGER_GROUP"]] as const) if (!!p[field] !== required) c.addIssue({ code:"custom",message:"Target fields must match the audience",path:[field] });
  if (p.reviewAt && p.effectiveAt && Date.parse(p.reviewAt) <= Date.parse(p.effectiveAt) || p.expiresAt && p.effectiveAt && Date.parse(p.expiresAt) <= Date.parse(p.effectiveAt)) c.addIssue({code:"custom",message:"Invalid content dates"});
});
const base = z.strictObject({confirmed:z.literal(true),idempotencyKey:z.string().uuid()});
const version = base.extend({versionId:id,revision:z.number().int().min(0)});
export const knowledgeCommand = z.discriminatedUnion("operation",[
  base.extend({operation:z.literal("CREATE"),kind:z.enum(knowledgeKinds),payload:knowledgePayload}),
  version.extend({operation:z.literal("EDIT"),payload:knowledgePayload}),
  version.extend({operation:z.enum(["SUBMIT","REVIEW","PUBLISH","ARCHIVE","NEW_VERSION"]),reason:text.optional()}),
  version.extend({operation:z.literal("SCHEDULE"),scheduledAt:z.iso.datetime({offset:true})}),
  base.extend({operation:z.enum(["READ","ACK","INBOX_ARCHIVE"]),versionId:id,assignmentId:id.optional(),evidenceReference:id.optional()}),
  version.extend({operation:z.literal("LINK"),resourceType:z.enum(["TASK","LEAD","FOLLOWUP"]),resourceId:id}),
  version.extend({operation:z.literal("NOTIFY"),assignmentIds:z.array(id).min(1).max(25)})
]);
export const knowledgeQuery = z.object({assignmentId:id.optional(),kind:z.enum(knowledgeKinds),management:z.boolean().default(false),search:z.string().trim().max(200).default(""),organizationId:id.optional(),status:z.enum(["DRAFT","IN_REVIEW","SCHEDULED","PUBLISHED","ARCHIVED","EXPIRED"]).optional(),resourceType:z.enum(resourceKinds).optional(),unread:z.boolean().default(false),required:z.boolean().default(false),priority:z.enum(["LOW","NORMAL","HIGH","CRITICAL"]).optional(),after:id.optional(),limit:z.number().int().min(1).max(100).default(25)}).strict();
