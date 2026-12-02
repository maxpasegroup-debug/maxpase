import { collection, link, index, Int32, Double, createId, randomUUID } from "../schema.mjs";

export const NiceJobsTemplate = collection("NiceJobsTemplate", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  productId: { type: String, required: true },
  code: { type: String, required: true },
  status: { type: String, required: true, default: "DRAFT" },
  visibility: { type: String, required: true, default: "INTERNAL" },
  revision: { type: Int32, required: true, default: 0 },
  publishedVersionId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsTemplate, "company", "Organization", "companyId", "niceJobsTemplates");
link(NiceJobsTemplate, "product", "Product", "productId", "niceJobsTemplates");
link(NiceJobsTemplate, "publishedVersion", "NiceJobsVersion", "publishedVersionId", "publishedFor", { one: true });
index(NiceJobsTemplate, ["publishedVersionId"], { unique: true });
index(NiceJobsTemplate, ["companyId", "code"], { unique: true });
index(NiceJobsTemplate, ["companyId", "status", "_id"]);

export const NiceJobsVersion = collection("NiceJobsVersion", {
  writeSequence: { type: Int32, required: true, default: 0 },
  _id: { type: String, alias: "id", required: true, default: createId },
  templateId: { type: String, required: true },
  number: { type: Int32, required: true },
  title: { type: String, required: true },
  description: { type: String },
  engagement: { type: String, required: true, default: "PART_TIME_INCENTIVE" },
  context: { type: String },
  configuration: { type: String },
  status: { type: String, required: true, default: "DRAFT" },
  revision: { type: Int32, required: true, default: 0 },
  publishedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsVersion, "template", "NiceJobsTemplate", "templateId", "versions");
index(NiceJobsVersion, ["templateId", "number"], { unique: true });
index(NiceJobsVersion, ["templateId", "status", "_id"]);

export const NiceJobsVersionArea = collection("NiceJobsVersionArea", {
  versionId: { type: String, required: true },
  divisionId: { type: String, required: true },
  _id: { type: String, alias: "id", required: true, default: createId },
});
link(NiceJobsVersionArea, "version", "NiceJobsVersion", "versionId", "areas");
link(NiceJobsVersionArea, "division", "Organization", "divisionId", "niceJobsAreas");
index(NiceJobsVersionArea, ["versionId", "divisionId"], { unique: true });
index(NiceJobsVersionArea, ["divisionId", "versionId"]);

export const NiceJobsApplication = collection("NiceJobsApplication", {
  reviewRequestId: { type: String },
  reviewNeedsMore: { type: Boolean, required: true, default: false },
  _id: { type: String, alias: "id", required: true, default: createId },
  reference: { type: String, required: true, default: randomUUID },
  applicationId: { type: String },
  candidateId: { type: String, required: true },
  creatorUserId: { type: String, required: true },
  companyId: { type: String, required: true },
  versionId: { type: String, required: true },
  divisionId: { type: String, required: true },
  status: { type: String, required: true, default: "DRAFT" },
  eligibilityStatus: { type: String, required: true, default: "NOT_CONFIGURED" },
  screeningStatus: { type: String, required: true, default: "NOT_CONFIGURED" },
  answers: { type: String, required: true, default: "{}" },
  candidateMessage: { type: String },
  activeKey: { type: String },
  revision: { type: Int32, required: true, default: 0 },
  submittedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsApplication, "reviewRequest", "OperationalRequest", "reviewRequestId", "niceJobsApplication", { one: true });
link(NiceJobsApplication, "candidate", "Person", "candidateId", "niceJobsApplications");
link(NiceJobsApplication, "creator", "User", "creatorUserId", "niceJobsApplications");
link(NiceJobsApplication, "company", "Organization", "companyId", "niceJobsApplications");
link(NiceJobsApplication, "area", "NiceJobsVersionArea", ["versionId", "divisionId"], "applications", { foreign: ["versionId", "divisionId"] });
index(NiceJobsApplication, ["reviewRequestId"], { unique: true });
index(NiceJobsApplication, ["reference"], { unique: true });
index(NiceJobsApplication, ["applicationId"], { unique: true });
index(NiceJobsApplication, ["activeKey"], { unique: true });
index(NiceJobsApplication, ["companyId", "candidateId", "_id"]);
index(NiceJobsApplication, ["companyId", "divisionId", "status", "_id"]);
index(NiceJobsApplication, ["companyId", "divisionId", "_id"]);
index(NiceJobsApplication, ["companyId", "versionId", "status", "_id"]);

export const NiceJobsApplicationSequence = collection("NiceJobsApplicationSequence", {
  _id: { type: Int32, alias: "year", required: true },
  value: { type: Int32, required: true },
});

export const NiceJobsApplicationHistory = collection("NiceJobsApplicationHistory", {
  _id: { type: String, alias: "id", required: true, default: createId },
  applicationId: { type: String, required: true },
  revision: { type: Int32, required: true },
  eventId: { type: String, required: true },
  action: { type: String, required: true },
  previousState: { type: String, required: true },
  nextState: { type: String, required: true },
  internalReason: { type: String },
  candidateMessage: { type: String },
  evidence: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsApplicationHistory, "application", "NiceJobsApplication", "applicationId", "history");
index(NiceJobsApplicationHistory, ["eventId"], { unique: true });
index(NiceJobsApplicationHistory, ["applicationId", "revision"], { unique: true });

export const NiceJobsInterview = collection("NiceJobsInterview", {
  _id: { type: String, alias: "id", required: true, default: createId },
  reference: { type: String, required: true, default: randomUUID },
  applicationId: { type: String, required: true },
  number: { type: Int32, required: true },
  type: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING" },
  revision: { type: Int32, required: true, default: 0 },
  scheduledAt: { type: Date },
  duration: { type: Int32, required: true },
  location: { type: String },
  instructions: { type: String },
  completedAt: { type: Date },
  createdByUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsInterview, "application", "NiceJobsApplication", "applicationId", "interviews");
link(NiceJobsInterview, "creator", "User", "createdByUserId", "niceJobsInterviewsCreated");
index(NiceJobsInterview, ["reference"], { unique: true });
index(NiceJobsInterview, ["applicationId", "number"], { unique: true });
index(NiceJobsInterview, ["applicationId", "status", "_id"]);
index(NiceJobsInterview, ["scheduledAt", "applicationId"]);

export const NiceJobsInterviewer = collection("NiceJobsInterviewer", {
  interviewId: { type: String, required: true },
  userId: { type: String, required: true },
  personId: { type: String, required: true },
  _id: { type: String, alias: "id", required: true, default: createId },
});
link(NiceJobsInterviewer, "interview", "NiceJobsInterview", "interviewId", "interviewers");
link(NiceJobsInterviewer, "user", "User", "userId", "niceJobsInterviewAssignments");
index(NiceJobsInterviewer, ["interviewId", "userId"], { unique: true });
index(NiceJobsInterviewer, ["userId", "interviewId"]);

export const NiceJobsInterviewEvaluation = collection("NiceJobsInterviewEvaluation", {
  _id: { type: String, alias: "id", required: true, default: createId },
  interviewId: { type: String, required: true },
  userId: { type: String, required: true },
  answers: { type: String, required: true },
  scores: { type: String, required: true },
  weightedScore: { type: Double, required: true },
  notes: { type: String, required: true },
  recommendation: { type: String, required: true },
  submittedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsInterviewEvaluation, "interviewer", "NiceJobsInterviewer", ["interviewId", "userId"], "evaluation", { one: true, foreign: ["interviewId", "userId"] });
index(NiceJobsInterviewEvaluation, ["interviewId", "userId"], { unique: true });

export const NiceJobsOffer = collection("NiceJobsOffer", {
  _id: { type: String, alias: "id", required: true, default: createId },
  reference: { type: String, required: true, default: randomUUID },
  applicationId: { type: String, required: true },
  number: { type: Int32, required: true },
  status: { type: String, required: true, default: "DRAFT" },
  revision: { type: Int32, required: true, default: 0 },
  snapshot: { type: String, required: true },
  activeKey: { type: String },
  issuedAt: { type: Date },
  expiresAt: { type: Date },
  viewedAt: { type: Date },
  acceptedAt: { type: Date },
  declinedAt: { type: Date },
  declineReason: { type: String },
  createdByUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsOffer, "application", "NiceJobsApplication", "applicationId", "offers");
link(NiceJobsOffer, "creator", "User", "createdByUserId", "niceJobsOffersCreated");
index(NiceJobsOffer, ["reference"], { unique: true });
index(NiceJobsOffer, ["activeKey"], { unique: true });
index(NiceJobsOffer, ["applicationId", "number"], { unique: true });
index(NiceJobsOffer, ["applicationId", "status", "_id"]);
