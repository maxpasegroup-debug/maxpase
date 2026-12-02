import { z } from "zod";
import { enquiryStages } from "@demo/enquiries";
import { demoAgreementForTask } from "@demo/agreements";
import { DemoRuleError, type DemoCommand } from "@demo/engine";

const identifier = z.string().min(1).max(128);
const opportunity = z.enum(["aira", "nidus"]);
const monthlyTarget = z.number().int().positive().safe();
export const participantCommandSchema = z.discriminatedUnion("type", [
  z.object({type:z.literal("save-profile"),name:z.string().trim().min(2).max(80),language:z.enum(["en","ml","ta","hi","kn"]),timezone:z.string().min(1).max(64)}).strict(),
  z.object({type:z.literal("ask-mentor"),key:z.string().uuid(),conversation:z.string().uuid(),question:z.string().trim().min(2).max(1200)}).strict(),
  z.object({type:z.literal("contact-support"),key:z.string().uuid(),subject:z.string().trim().min(3).max(100),message:z.string().trim().min(10).max(1500)}).strict(),
  z.object({type:z.literal("notice-read"),id:identifier,read:z.boolean()}).strict(),
  z.object({type:z.literal("save-task-draft"),taskId:identifier,response:z.string().trim().min(1).max(1500)}).strict(),
  z.object({ type: z.literal("start-task"), taskId: identifier }),
  z.object({ type: z.literal("complete-task"), taskId: identifier, answer: z.string().max(2000).optional(), target: monthlyTarget.optional() }),
  z.object({ type: z.literal("create-enquiry"), requestId: identifier, opportunityId: opportunity, learner: z.string().max(70), question: z.string().max(400), agreedContact: z.string().max(160), consent: z.literal(true) }).strict(),
  z.object({ type: z.literal("edit-enquiry"), enquiryId: identifier, question: z.string().max(400), agreedContact: z.string().max(160), stage: z.enum(enquiryStages), followupAt: z.string().max(16).optional() }).strict(),
  z.object({ type: z.literal("apply-enquiry"), enquiryId: identifier }).strict(),
  z.object({ type: z.literal("submit-enquiry"), enquiryId: identifier }).strict(),
  z.object({ type: z.literal("set-target"), target: monthlyTarget }),
  z.object({ type: z.literal("start-month"), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }),
]);

export function participantCommand(form: FormData): DemoCommand {
  const raw = form.get("command");
  if (typeof raw !== "string" || raw.length > 3000) throw new DemoRuleError("Choose an available participant action.");
  const command = JSON.parse(raw);
  if (!command || typeof command !== "object") throw new DemoRuleError("Choose an available participant action.");
  if (command.type === "ask-mentor") command.question = form.get("question");
  if (command.type === "contact-support") { command.subject = form.get("subject"); command.message = form.get("message"); }
  if (command.type === "save-profile") { command.name = form.get("name"); command.language = form.get("language"); command.timezone = form.get("timezone"); }
  if (command.type === "create-enquiry" || command.type === "edit-enquiry") {
    const fields = command.type === "create-enquiry" ? ["opportunityId","learner","question","agreedContact"] : ["question","agreedContact","stage","followupAt"];
    for (const field of fields) command[field] = form.get(field) ?? undefined;
    if (command.type === "create-enquiry") command.consent = form.get("consent") === "on";
  }
  if (command.type === "complete-task" && form.get("intent") === "save-draft")
    return participantCommandSchema.parse({type:"save-task-draft",taskId:command.taskId,response:form.get("answer")});
  if (command.type === "complete-task") {
    if (command.taskId === "l1-m01-t1" && form.get("introductionCheck") !== "verified")
      throw new DemoRuleError("Review the walkthrough. An admission generates demo entitlement after eligibility and verification.");
    const agreement = demoAgreementForTask(command.taskId);
    if (agreement && (form.get("agreementVersion") !== agreement.version || form.get("answer") !== "accept"))
      throw new DemoRuleError("Review and accept the current version of this assignment.");
    if (form.has("answer") || form.has("response")) command.answer = form.get("answer") ?? form.get("response");
  }
  if ((command.type === "set-target" || command.type === "complete-task") && form.has("target")) command.target = Number(form.get("target"));
  return participantCommandSchema.parse(command);
}
