import { collection, link, index, Int32, Double, createId, randomUUID } from "../schema.mjs";

export const NiceJobsWorkerProfile = collection("NiceJobsWorkerProfile", {
  _id: { type: String, alias: "id", required: true, default: createId },
  personId: { type: String, required: true },
  companyId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsWorkerProfile, "person", "Person", "personId", "niceJobsProfiles");
link(NiceJobsWorkerProfile, "company", "Organization", "companyId", "niceJobsProfiles");
index(NiceJobsWorkerProfile, ["companyId", "personId"], { unique: true });

export const NiceJobsAssignment = collection("NiceJobsAssignment", {
  onboardingId: { type: String },
  readinessReviewId: { type: String },
  activatedAt: { type: Date },
  activatedByUserId: { type: String },
  _id: { type: String, alias: "id", required: true, default: createId },
  profileId: { type: String, required: true },
  versionId: { type: String, required: true },
  divisionId: { type: String, required: true },
  managerId: { type: String },
  status: { type: String, required: true, default: "PREPARED" },
  lifecycle: { type: String, required: true, default: "APPLICANT" },
  revision: { type: Int32, required: true, default: 0 },
  startDate: { type: Date },
  endDate: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsAssignment, "onboarding", "NiceJobsOnboarding", "onboardingId", "assignment", { one: true });
link(NiceJobsAssignment, "readinessReview", "NiceJobsTrainingReview", "readinessReviewId", "activatedAssignment", { one: true });
link(NiceJobsAssignment, "activatedBy", "User", "activatedByUserId", "activatedWorkers");
link(NiceJobsAssignment, "profile", "NiceJobsWorkerProfile", "profileId", "assignments");
link(NiceJobsAssignment, "version", "NiceJobsVersion", "versionId", "assignments");
link(NiceJobsAssignment, "division", "Organization", "divisionId", "niceJobsAssignments");
link(NiceJobsAssignment, "manager", "Person", "managerId", "managedJobAssignments");
index(NiceJobsAssignment, ["onboardingId"], { unique: true });
index(NiceJobsAssignment, ["readinessReviewId"], { unique: true });
index(NiceJobsAssignment, ["profileId", "versionId", "divisionId"], { unique: true });
index(NiceJobsAssignment, ["divisionId", "status", "_id"]);
index(NiceJobsAssignment, ["divisionId", "_id"]);
index(NiceJobsAssignment, ["divisionId", "lifecycle", "_id"]);
index(NiceJobsAssignment, ["profileId", "status", "_id"]);
index(NiceJobsAssignment, ["versionId", "_id"]);
index(NiceJobsAssignment, ["managerId", "status", "_id"]);

export const NiceJobsDailyReport = collection("NiceJobsDailyReport", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true },
  reportDate: { type: String, required: true },
  timezone: { type: String, required: true },
  revision: { type: Int32, required: true, default: 0 },
  supersedesId: { type: String },
  taskSnapshot: { type: String, required: true },
  operationalSnapshot: { type: String },
  blockerSnapshot: { type: String, required: true },
  notes: { type: String },
  correctionReason: { type: String },
  submittedByUserId: { type: String, required: true },
  submittedByPersonId: { type: String, required: true },
  submittedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsDailyReport, "assignment", "NiceJobsAssignment", "assignmentId", "dailyReports");
link(NiceJobsDailyReport, "supersedes", "NiceJobsDailyReport", "supersedesId", "correction", { one: true });
link(NiceJobsDailyReport, "submittedBy", "User", "submittedByUserId", "dailyReports");
index(NiceJobsDailyReport, ["supersedesId"], { unique: true });
index(NiceJobsDailyReport, ["assignmentId", "reportDate", "revision"], { unique: true });
index(NiceJobsDailyReport, ["assignmentId", "reportDate", "_id"]);

export const NiceJobsLeadPolicy = collection("NiceJobsLeadPolicy", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  divisionId: { type: String, required: true },
  name: { type: String, required: true },
  definitionId: { type: String, required: true },
  status: { type: String, required: true, default: "ACTIVE" },
  allowedSources: { type: String, required: true },
  followupRequiredStates: { type: String, required: true },
  claimAllowed: { type: Boolean, required: true, default: false },
  unassignAllowed: { type: Boolean, required: true, default: false },
  createdByUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsLeadPolicy, "company", "Organization", "companyId", "leadPoliciesCompany");
link(NiceJobsLeadPolicy, "division", "Organization", "divisionId", "leadPoliciesDivision");
link(NiceJobsLeadPolicy, "definition", "WorkflowDefinition", "definitionId", "leadPolicies");
link(NiceJobsLeadPolicy, "createdBy", "User", "createdByUserId", "leadPolicies");
index(NiceJobsLeadPolicy, ["companyId", "divisionId", "status", "_id"]);

export const NiceJobsLeadEligibility = collection("NiceJobsLeadEligibility", {
  policyId: { type: String, required: true },
  versionId: { type: String, required: true },
  _id: { type: String, alias: "id", required: true, default: createId },
});
link(NiceJobsLeadEligibility, "policy", "NiceJobsLeadPolicy", "policyId", "eligibility");
link(NiceJobsLeadEligibility, "version", "NiceJobsVersion", "versionId", "leadEligibility");
index(NiceJobsLeadEligibility, ["policyId", "versionId"], { unique: true });
index(NiceJobsLeadEligibility, ["versionId", "policyId"]);

export const NiceJobsLead = collection("NiceJobsLead", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  divisionId: { type: String, required: true },
  policyId: { type: String, required: true },
  workflowInstanceId: { type: String },
  name: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String },
  location: { type: String },
  metadata: { type: String },
  source: { type: String, required: true },
  externalReference: { type: String },
  priority: { type: String, required: true, default: "NORMAL" },
  currentWorkerAssignmentId: { type: String },
  revision: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsLead, "company", "Organization", "companyId", "leadsCompany");
link(NiceJobsLead, "division", "Organization", "divisionId", "leadsDivision");
link(NiceJobsLead, "policy", "NiceJobsLeadPolicy", "policyId", "leads");
link(NiceJobsLead, "workflowInstance", "WorkflowInstance", "workflowInstanceId", "lead", { one: true });
link(NiceJobsLead, "currentWorkerAssignment", "NiceJobsAssignment", "currentWorkerAssignmentId", "ownedLeads");
index(NiceJobsLead, ["workflowInstanceId"], { unique: true });
index(NiceJobsLead, ["companyId", "divisionId", "source", "externalReference"], { unique: true });
index(NiceJobsLead, ["companyId", "divisionId", "_id"]);
index(NiceJobsLead, ["companyId", "divisionId", "phone"]);
index(NiceJobsLead, ["companyId", "divisionId", "email"]);
index(NiceJobsLead, ["currentWorkerAssignmentId", "priority", "_id"]);
index(NiceJobsLead, ["policyId", "_id"]);
index(NiceJobsLead, ["companyId", "divisionId", "source", "createdAt", "_id"]);

export const NiceJobsLeadAssignment = collection("NiceJobsLeadAssignment", {
  _id: { type: String, alias: "id", required: true, default: createId },
  leadId: { type: String, required: true },
  workerAssignmentId: { type: String, required: true },
  assignedByUserId: { type: String, required: true },
  assignedAt: { type: Date, required: true, default: Date.now },
  unassignedAt: { type: Date },
  reason: { type: String, required: true },
  status: { type: String, required: true, default: "ACTIVE" },
});
link(NiceJobsLeadAssignment, "lead", "NiceJobsLead", "leadId", "assignments");
link(NiceJobsLeadAssignment, "workerAssignment", "NiceJobsAssignment", "workerAssignmentId", "leadAssignments");
link(NiceJobsLeadAssignment, "assignedBy", "User", "assignedByUserId", "leadAssignments");
index(NiceJobsLeadAssignment, ["leadId", "status", "_id"]);
index(NiceJobsLeadAssignment, ["workerAssignmentId", "assignedAt", "_id"]);

export const NiceJobsLeadActivity = collection("NiceJobsLeadActivity", {
  _id: { type: String, alias: "id", required: true, default: createId },
  leadId: { type: String, required: true },
  eventId: { type: String, required: true },
  workerAssignmentId: { type: String },
  kind: { type: String, required: true },
  visibility: { type: String, required: true, default: "WORKER" },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsLeadActivity, "lead", "NiceJobsLead", "leadId", "activities");
link(NiceJobsLeadActivity, "event", "OperationalEvent", "eventId", "leadActivity", { one: true });
link(NiceJobsLeadActivity, "workerAssignment", "NiceJobsAssignment", "workerAssignmentId", "leadActivities");
index(NiceJobsLeadActivity, ["eventId"], { unique: true });
index(NiceJobsLeadActivity, ["leadId", "visibility", "_id"]);
index(NiceJobsLeadActivity, ["workerAssignmentId", "kind", "createdAt", "leadId"]);

export const NiceJobsLeadFollowup = collection("NiceJobsLeadFollowup", {
  _id: { type: String, alias: "id", required: true, default: createId },
  leadId: { type: String, required: true },
  assignmentHistoryId: { type: String, required: true },
  workerAssignmentId: { type: String, required: true },
  scheduledAt: { type: Date, required: true },
  type: { type: String, required: true },
  purpose: { type: String, required: true },
  notes: { type: String },
  status: { type: String, required: true, default: "SCHEDULED" },
  revision: { type: Int32, required: true, default: 0 },
  completedAt: { type: Date },
  outcome: { type: String },
  nextAction: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsLeadFollowup, "lead", "NiceJobsLead", "leadId", "followups");
link(NiceJobsLeadFollowup, "assignmentHistory", "NiceJobsLeadAssignment", "assignmentHistoryId", "followups");
link(NiceJobsLeadFollowup, "workerAssignment", "NiceJobsAssignment", "workerAssignmentId", "leadFollowups");
index(NiceJobsLeadFollowup, ["workerAssignmentId", "status", "scheduledAt", "_id"]);
index(NiceJobsLeadFollowup, ["leadId", "status", "_id"]);

export const TaskEvidence = collection("TaskEvidence", {
  _id: { type: String, alias: "id", required: true, default: createId },
  taskId: { type: String, required: true },
  actorUserId: { type: String, required: true },
  actorPersonId: { type: String, required: true },
  data: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(TaskEvidence, "task", "Task", "taskId", "evidence");
link(TaskEvidence, "actor", "User", "actorUserId", "taskEvidence");
index(TaskEvidence, ["taskId", "actorPersonId", "createdAt"]);

export const NiceJobsTrainingPlan = collection("NiceJobsTrainingPlan", {
  _id: { type: String, alias: "id", required: true, default: createId },
  versionId: { type: String, required: true },
  configuration: { type: String, required: true },
  fingerprint: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsTrainingPlan, "version", "NiceJobsVersion", "versionId", "trainingPlan", { one: true });
index(NiceJobsTrainingPlan, ["versionId"], { unique: true });

export const NiceJobsOnboarding = collection("NiceJobsOnboarding", {
  _id: { type: String, alias: "id", required: true, default: createId },
  reference: { type: String, required: true, default: randomUUID },
  applicationId: { type: String, required: true },
  offerId: { type: String, required: true },
  planId: { type: String, required: true },
  status: { type: String, required: true, default: "NOT_STARTED" },
  readinessStatus: { type: String, required: true, default: "PENDING" },
  revision: { type: Int32, required: true, default: 0 },
  reviewerUserId: { type: String },
  reviewerPersonId: { type: String },
  readinessReviewerUserId: { type: String },
  readinessReviewerPersonId: { type: String },
  startedAt: { type: Date },
  orientationCompletedAt: { type: Date },
  ojtStartedAt: { type: Date },
  ojtCompletedAt: { type: Date },
  completedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsOnboarding, "application", "NiceJobsApplication", "applicationId", "onboarding", { one: true });
link(NiceJobsOnboarding, "offer", "NiceJobsOffer", "offerId", "onboarding", { one: true });
link(NiceJobsOnboarding, "plan", "NiceJobsTrainingPlan", "planId", "enrollments");
link(NiceJobsOnboarding, "reviewer", "User", "reviewerUserId", "ojtEnrollments");
link(NiceJobsOnboarding, "readinessReviewer", "User", "readinessReviewerUserId", "readinessEnrollments");
index(NiceJobsOnboarding, ["reference"], { unique: true });
index(NiceJobsOnboarding, ["applicationId"], { unique: true });
index(NiceJobsOnboarding, ["offerId"], { unique: true });
index(NiceJobsOnboarding, ["status", "_id"]);
index(NiceJobsOnboarding, ["planId", "status", "_id"]);
index(NiceJobsOnboarding, ["readinessStatus", "_id"]);
index(NiceJobsOnboarding, ["reviewerUserId", "reviewerPersonId", "status", "_id"]);
index(NiceJobsOnboarding, ["readinessReviewerUserId", "readinessReviewerPersonId", "status", "_id"]);

export const NiceJobsTrainingProgress = collection("NiceJobsTrainingProgress", {
  _id: { type: String, alias: "id", required: true, default: createId },
  onboardingId: { type: String, required: true },
  phase: { type: String, required: true },
  key: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING" },
  attempt: { type: Int32, required: true, default: 0 },
  revision: { type: Int32, required: true, default: 0 },
  dueAt: { type: Date },
  assignedAt: { type: Date, required: true, default: Date.now },
  startedAt: { type: Date },
  playbackSecond: { type: Int32 },
  completedAt: { type: Date },
});
link(NiceJobsTrainingProgress, "onboarding", "NiceJobsOnboarding", "onboardingId", "progress");
index(NiceJobsTrainingProgress, ["onboardingId", "phase", "key"], { unique: true });
index(NiceJobsTrainingProgress, ["onboardingId", "phase", "status", "_id"]);
index(NiceJobsTrainingProgress, ["onboardingId", "_id"]);

export const NiceJobsTrainingSubmission = collection("NiceJobsTrainingSubmission", {
  _id: { type: String, alias: "id", required: true, default: createId },
  progressId: { type: String, required: true },
  attempt: { type: Int32, required: true },
  data: { type: String, required: true },
  result: { type: String, required: true, default: "PENDING" },
  score: { type: Double },
  actorUserId: { type: String, required: true },
  actorPersonId: { type: String, required: true },
  submittedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsTrainingSubmission, "progress", "NiceJobsTrainingProgress", "progressId", "submissions");
link(NiceJobsTrainingSubmission, "actor", "User", "actorUserId", "trainingSubmissions");
index(NiceJobsTrainingSubmission, ["progressId", "attempt"], { unique: true });

export const NiceJobsTrainingReview = collection("NiceJobsTrainingReview", {
  _id: { type: String, alias: "id", required: true, default: createId },
  onboardingId: { type: String, required: true },
  submissionId: { type: String },
  kind: { type: String, required: true },
  outcome: { type: String, required: true },
  privateNotes: { type: String, required: true },
  feedback: { type: String },
  requirements: { type: String },
  reviewerUserId: { type: String, required: true },
  reviewerPersonId: { type: String, required: true },
  eventId: { type: String, required: true },
  reviewedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsTrainingReview, "onboarding", "NiceJobsOnboarding", "onboardingId", "reviews");
link(NiceJobsTrainingReview, "submission", "NiceJobsTrainingSubmission", "submissionId", "review", { one: true });
link(NiceJobsTrainingReview, "reviewer", "User", "reviewerUserId", "trainingReviews");
link(NiceJobsTrainingReview, "event", "OperationalEvent", "eventId", "trainingReviews");
index(NiceJobsTrainingReview, ["submissionId"], { unique: true });
index(NiceJobsTrainingReview, ["eventId"], { unique: true });
index(NiceJobsTrainingReview, ["onboardingId", "kind", "_id"]);
index(NiceJobsTrainingReview, ["reviewerUserId", "kind", "outcome", "_id"]);

export const NiceJobsReferralLink = collection("NiceJobsReferralLink", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true },
  versionId: { type: String, required: true },
  companyId: { type: String, required: true },
  token: { type: String, required: true },
  destination: { type: String, required: true },
  status: { type: String, required: true, default: "ACTIVE" },
  createdAt: { type: Date, required: true, default: Date.now },
  revokedAt: { type: Date },
});
link(NiceJobsReferralLink, "assignment", "NiceJobsAssignment", "assignmentId", "referralLink", { one: true });
link(NiceJobsReferralLink, "version", "NiceJobsVersion", "versionId", "referralLinks");
link(NiceJobsReferralLink, "company", "Organization", "companyId", "niceJobsReferralLinks");
index(NiceJobsReferralLink, ["assignmentId"], { unique: true });
index(NiceJobsReferralLink, ["token"], { unique: true });
index(NiceJobsReferralLink, ["companyId", "status", "_id"]);

export const NiceJobsAdmission = collection("NiceJobsAdmission", {
  writeSequence: { type: Int32, required: true, default: 0 },
  _id: { type: String, alias: "id", required: true, default: createId },
  referralId: { type: String, required: true },
  enquiryId: { type: String },
  companyId: { type: String, required: true },
  externalApplicationId: { type: String },
  externalAdmissionId: { type: String, required: true },
  eventReference: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING_VERIFICATION" },
  evidenceReference: { type: String, required: true },
  verificationEvidenceReference: { type: String },
  recordedByUserId: { type: String, required: true },
  verifiedByUserId: { type: String },
  recordedAt: { type: Date, required: true, default: Date.now },
  verifiedAt: { type: Date },
});
link(NiceJobsAdmission, "referral", "NiceJobsReferralLink", "referralId", "admissions");
link(NiceJobsAdmission, "enquiry", "NiceJobsLead", "enquiryId", "admissions");
link(NiceJobsAdmission, "company", "Organization", "companyId", "niceJobsAdmissions");
link(NiceJobsAdmission, "recordedBy", "User", "recordedByUserId", "niceJobsAdmissionsRecorded");
link(NiceJobsAdmission, "verifiedBy", "User", "verifiedByUserId", "niceJobsAdmissionsVerified");
index(NiceJobsAdmission, ["eventReference"], { unique: true });
index(NiceJobsAdmission, ["companyId", "externalAdmissionId"], { unique: true });
index(NiceJobsAdmission, ["enquiryId", "companyId", "recordedAt"]);
index(NiceJobsAdmission, ["referralId", "status", "_id"]);
index(NiceJobsAdmission, ["referralId", "status", "verifiedAt", "_id"]);
index(NiceJobsAdmission, ["companyId", "status", "_id"]);

export const NiceJobsSourceEvent = collection("NiceJobsSourceEvent", {
  _id: { type: String, alias: "id", required: true, default: createId },
  connectionId: { type: String, required: true },
  companyId: { type: String, required: true },
  referralId: { type: String },
  admissionId: { type: String },
  externalEventId: { type: String, required: true },
  eventType: { type: String, required: true },
  externalApplicationId: { type: String },
  externalAdmissionId: { type: String },
  externalTransactionId: { type: String },
  amountMinor: { type: BigInt },
  currency: { type: String },
  fingerprint: { type: String, required: true },
  payload: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING_REVIEW" },
  failureCode: { type: String },
  attempts: { type: Int32, required: true, default: 1 },
  occurredAt: { type: Date, required: true },
  receivedAt: { type: Date, required: true, default: Date.now },
  reviewedByUserId: { type: String },
  submittedByUserId: { type: String },
  reviewedAt: { type: Date },
  reviewEvidence: { type: String },
});
link(NiceJobsSourceEvent, "connection", "NiceJobsSourceConnection", "connectionId", "events");
link(NiceJobsSourceEvent, "company", "Organization", "companyId", "niceJobsSourceEvents");
link(NiceJobsSourceEvent, "referral", "NiceJobsReferralLink", "referralId", "sourceEvents");
link(NiceJobsSourceEvent, "admission", "NiceJobsAdmission", "admissionId", "sourceEvents");
link(NiceJobsSourceEvent, "reviewedBy", "User", "reviewedByUserId", "niceJobsSourceEventsReviewed");
link(NiceJobsSourceEvent, "submittedBy", "User", "submittedByUserId", "niceJobsSourceEventsSubmitted");
index(NiceJobsSourceEvent, ["connectionId", "externalEventId"], { unique: true });
index(NiceJobsSourceEvent, ["companyId", "eventType", "status", "_id"]);
index(NiceJobsSourceEvent, ["referralId", "eventType", "status", "_id"]);
index(NiceJobsSourceEvent, ["companyId", "externalTransactionId"]);
index(NiceJobsSourceEvent, ["companyId", "externalTransactionId", "eventType"], { unique: true });

export const NiceJobsSourceConnection = collection("NiceJobsSourceConnection", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  name: { type: String, required: true },
  credentialReference: { type: String, required: true },
  status: { type: String, required: true, default: "DRAFT" },
  approvalReference: { type: String },
  creatorUserId: { type: String, required: true },
  approvedByUserId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  activatedAt: { type: Date },
});
link(NiceJobsSourceConnection, "company", "Organization", "companyId", "niceJobsSourceConnections");
link(NiceJobsSourceConnection, "creator", "User", "creatorUserId", "niceJobsSourceConnectionsCreated");
link(NiceJobsSourceConnection, "approvedBy", "User", "approvedByUserId", "niceJobsSourceConnectionsApproved");
index(NiceJobsSourceConnection, ["companyId", "status", "_id"]);

export const NiceJobsMonthlyActivityTemplate = collection("NiceJobsMonthlyActivityTemplate", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true }, productId: { type: String, required: true }, divisionId: { type: String, required: true },
  title: { type: String, required: true }, description: { type: String }, frequency: { type: String, required: true },
  weekday: { type: Int32 }, evidenceRequired: { type: Boolean, required: true, default: false },
  revision: { type: Int32, required: true, default: 0 }, createdAt: { type: Date, required: true, default: Date.now },
});
index(NiceJobsMonthlyActivityTemplate, ["companyId", "productId", "divisionId", "_id"]);

export const NiceJobsMonthlyActivityPlan = collection("NiceJobsMonthlyActivityPlan", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true }, month: { type: String, required: true },
  configuration: { type: String, required: true }, status: { type: String, required: true, default: "OPEN" },
  revision: { type: Int32, required: true, default: 0 }, startDay: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now }, closedAt: { type: Date }, closingNote: { type: String },
});
link(NiceJobsMonthlyActivityPlan, "assignment", "NiceJobsAssignment", "assignmentId", "monthlyActivityPlans");
index(NiceJobsMonthlyActivityPlan, ["assignmentId", "month"], { unique: true });

export const NiceJobsMonthlyActivityTask = collection("NiceJobsMonthlyActivityTask", {
  _id: { type: String, alias: "id", required: true, default: createId },
  planId: { type: String, required: true }, templateId: { type: String, required: true },
  date: { type: String, required: true }, taskId: { type: String, required: true },
});
link(NiceJobsMonthlyActivityTask, "plan", "NiceJobsMonthlyActivityPlan", "planId", "activities");
link(NiceJobsMonthlyActivityTask, "task", "Task", "taskId", "monthlyActivity", { one: true });
index(NiceJobsMonthlyActivityTask, ["planId", "templateId", "date"], { unique: true });
index(NiceJobsMonthlyActivityTask, ["taskId"], { unique: true });
