type Guidance = { owner: string | null; instruction: string };

export const pendingAppealAction = { owner: "Independent reviewer", instruction: "Review the participant’s appeal and send a response." };

type Application = { status: string; eligibilityStatus: string; screeningStatus: string };

export type AdminApplicationFacts = {
  appealPending?: boolean;
  reviewNeedsMore?: boolean;
  reviewRequested?: boolean;
  reviewStatus?: string;
  approvers?: string[];
  interviewRequired?: boolean | null;
  interview?: { status: string; scheduledAt: Date | null };
  offer?: { status: string; expiresAt: Date | null } | null;
  match?: { terms?: string; minimumCompletedLevels?: number };
  orientation?: { passed: boolean; accepted: boolean; attempts: number; maxAttempts: number } | null;
  submissionBlocked?: boolean;
};

export function adminApplicationAction(application: Application, facts: AdminApplicationFacts = {}, now = new Date()): Guidance {
  if (facts.appealPending) return pendingAppealAction;
  switch (application.status) {
    case "DRAFT":
    case "ORIENTATION_INVITED": {
      if (facts.submissionBlocked) return { owner: null, instruction: "This job is currently unavailable for submission." };
      if (application.status === "DRAFT") return { owner: "Participant", instruction: "Complete and submit the application." };
      const orientation = facts.orientation;
      if (orientation?.passed) return { owner: "Participant", instruction: orientation.accepted ? "Submit the detailed application." : "Acknowledge the role policies." };
      if (orientation && orientation.attempts >= orientation.maxAttempts) return { owner: "Participant", instruction: "Contact participant support about the orientation attempt limit." };
      return { owner: "Participant", instruction: orientation ? "Complete the role orientation." : "Complete orientation, acknowledge the policies and submit the detailed application." };
    }
    case "SUBMITTED": return { owner: "Application reviewer", instruction: "Evaluate the participant’s eligibility for this job." };
    case "ELIGIBILITY_REVIEW": return { owner: "Application reviewer", instruction: application.eligibilityStatus === "INELIGIBLE" ? "Review the ineligible result and record the decision." : "Verify the eligibility result and record a decision." };
    case "SCREENING": {
      const instructions: Record<string, string> = {
        PASSED: "Shortlist the participant or record a rejection.",
        FAILED: "Review the failed screening result and record the decision.",
        NEEDS_REVIEW: "Review the screening evidence and record the result."
      };
      return { owner: "Application reviewer", instruction: instructions[application.screeningStatus] ?? "Evaluate the application against the screening criteria." };
    }
    case "SHORTLISTED":
      if (facts.interviewRequired === false) return { owner: "Management reviewer", instruction: "Start the management review." };
      if (facts.interviewRequired) return { owner: "Interview coordinator", instruction: "Create the interview and select the interviewers." };
      return { owner: "Hiring team", instruction: "Check the interview policy and prepare the next review." };
    case "INTERVIEW":
      if (facts.interview?.status === "SCHEDULED") {
        if (facts.interview.scheduledAt && facts.interview.scheduledAt > now) return { owner: "Participant and interviewers", instruction: "Attend the scheduled interview." };
        return { owner: "Interview team", instruction: "Record attendance and submit the interview evaluation." };
      }
      if (facts.interview?.status === "COMPLETED") return { owner: "Interviewers", instruction: "Submit the outstanding interview evaluations." };
      if (facts.interview?.status === "RESCHEDULE_REQUESTED") return { owner: "Interview coordinator", instruction: "Set a new interview time." };
      return { owner: "Interview team", instruction: facts.interview?.status === "PENDING" ? "Schedule the interview." : "Coordinate the interview and record the outcome." };
    case "MANAGEMENT_REVIEW":
      if (facts.reviewNeedsMore) return { owner: "Management reviewer", instruction: "Follow up on the requested review before resubmitting." };
      if (["APPROVED", "REJECTED"].includes(facts.reviewStatus ?? "")) return { owner: "Management reviewer", instruction: "Release the recorded decision." };
      if (facts.reviewStatus && !["SUBMITTED", "PENDING"].includes(facts.reviewStatus)) return { owner: "Management reviewer", instruction: "Check the approval request and arrange the next review." };
      if (facts.reviewRequested) return {
        owner: facts.approvers?.length ? facts.approvers.join(", ") : "Management approver",
        instruction: "Review the pending management approval request."
      };
      return { owner: "Management reviewer", instruction: "Review the application and request a decision." };
    case "APPROVED":
      if (facts.offer?.status === "READY") return { owner: "Offer issuer", instruction: "Issue the reviewed offer." };
      if (facts.offer?.status === "DRAFT") return { owner: "Hiring team", instruction: "Review the offer terms and mark the draft ready to issue." };
      return { owner: "Hiring team", instruction: "Prepare the participant’s offer." };
    case "OFFER":
      if (facts.offer?.expiresAt && facts.offer.expiresAt <= now) {
        if (facts.match) return { owner: "NiceJobs", instruction: "The response deadline has passed. The system will close the expired match." };
        return { owner: "Hiring team", instruction: "Record the offer expiry or review the terms for a replacement." };
      }
      if (facts.offer && ["ISSUED", "VIEWED"].includes(facts.offer.status)) return { owner: "Participant", instruction: "Accept or decline the issued offer." };
      return { owner: "Hiring team", instruction: facts.offer === undefined ? "Check the current offer with the authorized issuer." : "Review the offer record and decide whether to issue a replacement." };
    case "OFFER_ACCEPTED": return { owner: null, instruction: "The participant accepted the offer. The hiring decision is complete." };
    case "OFFER_DECLINED": return { owner: null, instruction: "The participant declined the offer." };
    case "REJECTED": return { owner: null, instruction: "The rejection decision has been recorded." };
    case "WITHDRAWN": return { owner: null, instruction: "The participant withdrew the application." };
    case "CLOSED": return { owner: null, instruction: "This application is closed." };
    default: return { owner: "Hiring team", instruction: "Check the application history for the latest decision." };
  }
}
