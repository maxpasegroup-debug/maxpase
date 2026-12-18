import { DemoRuleError, unlockedDemoJobs, type DemoState } from "./engine";
import type { DemoOpportunityId } from "./policy";

export const enquiryStages = ["New", "Contacted", "Counselling", "Closed"] as const;
export type EnquiryStage = typeof enquiryStages[number];
export type Enquiry = {
  id: string; opportunityId: DemoOpportunityId; learner: string; question: string; agreedContact: string; createdAt: string;
  stage?: EnquiryStage; followupAt?: string; updatedAt?: string;
};
export type EnquiryCommand =
  | { type: "create-enquiry"; requestId: string; opportunityId: DemoOpportunityId; learner: string; question: string; agreedContact: string; consent: boolean }
  | { type: "edit-enquiry"; enquiryId: string; question: string; agreedContact: string; stage: EnquiryStage; followupAt?: string }
  | { type: "apply-enquiry"; enquiryId: string }
  | { type: "submit-enquiry"; enquiryId: string };

function note(value: string, max: number) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max || Array.from(text).some(char => char.charCodeAt(0) < 32) || /[<>]|\S+@\S+\.\S+|(?:\d[\s().-]*){8}/.test(text))
    throw new DemoRuleError("Use a short fictional example without contact numbers, email addresses or identifying documents.");
  return text;
}
export function updateEnquiry(state: DemoState, cmd: EnquiryCommand) {
  const existing = "enquiryId" in cmd ? state.enquiries.find(e => e.id === cmd.enquiryId) : undefined;
  const opportunityId = cmd.type === "create-enquiry" ? cmd.opportunityId : existing?.opportunityId;
  if (!opportunityId || !unlockedDemoJobs(state).some(job => job.id === opportunityId)) throw new DemoRuleError("Unlock this job level to manage enquiries.");
  if (cmd.type === "create-enquiry") {
    if (cmd.consent !== true || !/^[\w-]{1,80}$/.test(cmd.requestId)) throw new DemoRuleError("Record permission for the agreed follow-up.");
    const learner = note(cmd.learner, 70).replace(/\s+/g," "), question = note(cmd.question, 400), agreedContact = note(cmd.agreedContact, 160);
    const id = "enquiry-" + opportunityId + "-" + cmd.requestId;
    const sameRequest = state.enquiries.find(e => e.id === id);
    if (sameRequest && sameRequest.learner === learner && sameRequest.question === question && sameRequest.agreedContact === agreedContact) return false;
    if (sameRequest || state.enquiries.some(e => e.opportunityId === opportunityId && e.learner.trim().replace(/\s+/g," ").toLowerCase() === learner.toLowerCase()))
      throw new DemoRuleError("This learner already has an enquiry for this opportunity. Open the existing record.");
    state.enquiries.push({id, learner, question, agreedContact, opportunityId, createdAt: state.clock, stage:"New"});
    return true;
  }
  if (!existing) throw new DemoRuleError("Enquiry unavailable.");
  const application = state.applications.find(a => a.enquiryId === existing.id);
  const admission = application && state.admissions.find(a => a.applicationId === application.id);
  if (cmd.type === "edit-enquiry") {
    if (admission) throw new DemoRuleError("This record has entered independent review.");
    const question = note(cmd.question,400), agreedContact = note(cmd.agreedContact,160);
    if (!enquiryStages.includes(cmd.stage)) throw new DemoRuleError("Choose a counselling stage.");
    const followupAt = cmd.followupAt || undefined;
    if (followupAt && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(followupAt) || !Number.isFinite(Date.parse(followupAt+"Z")) ||
        new Date(followupAt+"Z").toISOString().slice(0,16) !== followupAt)) throw new DemoRuleError("Enter a valid follow-up date and time.");
    Object.assign(existing,{question,agreedContact,stage:cmd.stage,followupAt,updatedAt:state.clock});
    return true;
  }
  if (existing.stage === "Closed") throw new DemoRuleError("Reopen the enquiry before continuing.");
  if (cmd.type === "apply-enquiry") {
    if (application) return false;
    state.applications.push({id:"application-"+existing.id,enquiryId:existing.id,createdAt:state.clock});
    return true;
  }
  if (!application) throw new DemoRuleError("Record the application before submitting for review.");
  if (admission) return false;
  state.admissions.push({id:"admission-"+application.id, applicationId:application.id, opportunityId, learner:existing.learner,
    eligible:true,status:"pending",submittedAt:state.clock,verifiedAt:null,verifiedBy:null});
  return true;
}
