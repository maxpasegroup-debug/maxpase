import { collection, link, index, Int32, Double, createId, randomUUID } from "../schema.mjs";

export const NiceJobsKnowledge = collection("NiceJobsKnowledge", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  kind: { type: String, required: true },
  createdByUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsKnowledge, "company", "Organization", "companyId", "knowledgeCollections");
link(NiceJobsKnowledge, "creator", "User", "createdByUserId", "knowledgeCollections");
index(NiceJobsKnowledge, ["companyId", "kind"]);

export const NiceJobsKnowledgeVersion = collection("NiceJobsKnowledgeVersion", {
  _id: { type: String, alias: "id", required: true, default: createId },
  contentId: { type: String, required: true },
  number: { type: Int32, required: true },
  revision: { type: Int32, required: true, default: 0 },
  status: { type: String, required: true, default: "DRAFT" },
  current: { type: Boolean, required: true, default: false },
  organizationId: { type: String, required: true },
  audience: { type: String, required: true },
  visibility: { type: String, required: true, default: "WORKER" },
  jobId: { type: String },
  jobVersionId: { type: String },
  assignmentId: { type: String },
  managerId: { type: String },
  ownerUserId: { type: String, required: true },
  title: { type: String, required: true },
  summary: { type: String, required: true },
  captions: { type: String, required: true, default: "" },
  transcript: { type: String, required: true, default: "" },
  purpose: { type: String, required: true },
  body: { type: String },
  resourceType: { type: String },
  url: { type: String },
  privateReference: { type: String },
  communicationType: { type: String },
  communicationTemplateId: { type: String },
  relatedVersionId: { type: String },
  requiredAck: { type: Boolean, required: true, default: false },
  priority: { type: String, required: true, default: "NORMAL" },
  effectiveAt: { type: Date },
  reviewAt: { type: Date },
  expiresAt: { type: Date },
  scheduledAt: { type: Date },
  reviewedByUserId: { type: String },
  reviewedAt: { type: Date },
  publishedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsKnowledgeVersion, "content", "NiceJobsKnowledge", "contentId", "versions");
link(NiceJobsKnowledgeVersion, "organization", "Organization", "organizationId", "knowledgeScopes");
link(NiceJobsKnowledgeVersion, "job", "NiceJobsTemplate", "jobId", "knowledgeVersions");
link(NiceJobsKnowledgeVersion, "jobVersion", "NiceJobsVersion", "jobVersionId", "knowledgeVersions");
link(NiceJobsKnowledgeVersion, "assignment", "NiceJobsAssignment", "assignmentId", "knowledgeVersions");
link(NiceJobsKnowledgeVersion, "manager", "Person", "managerId", "knowledgeManagerGroups");
link(NiceJobsKnowledgeVersion, "owner", "User", "ownerUserId", "knowledgeVersions");
link(NiceJobsKnowledgeVersion, "communicationTemplate", "CommunicationTemplate", "communicationTemplateId", "workforcePublication", { one: true });
link(NiceJobsKnowledgeVersion, "relatedVersion", "NiceJobsKnowledgeVersion", "relatedVersionId", "relatedCommunications");
index(NiceJobsKnowledgeVersion, ["communicationTemplateId"], { unique: true });
index(NiceJobsKnowledgeVersion, ["contentId", "number"], { unique: true });
index(NiceJobsKnowledgeVersion, ["organizationId", "visibility", "status", "current", "_id"]);
index(NiceJobsKnowledgeVersion, ["jobId", "jobVersionId", "status", "current"]);
index(NiceJobsKnowledgeVersion, ["assignmentId", "managerId", "status", "current"]);
index(NiceJobsKnowledgeVersion, ["resourceType", "status", "current", "_id"]);

export const NiceJobsContentFile = collection("NiceJobsContentFile", {
  _id: { type: String, alias: "id", required: true, default: randomUUID },
  companyId: { type: String, required: true },
  organizationId: { type: String, required: true },
  uploaderUserId: { type: String, required: true },
  idempotencyKey: { type: String, required: true },
  fingerprint: { type: String, required: true },
  filename: { type: String, required: true },
  mime: { type: String, required: true },
  mediaType: { type: String, required: true },
  bytes: { type: Int32, required: true },
  digest: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsContentFile, "company", "Organization", "companyId", "niceJobsContentFiles");
link(NiceJobsContentFile, "organization", "Organization", "organizationId", "niceJobsScopedFiles");
link(NiceJobsContentFile, "uploader", "User", "uploaderUserId", "niceJobsContentUploads");
index(NiceJobsContentFile, ["uploaderUserId", "idempotencyKey"], { unique: true });
index(NiceJobsContentFile, ["companyId", "organizationId", "_id"]);

export const NiceJobsPortalSetting = collection("NiceJobsPortalSetting", {
  supportAssigneeUserId: { type: String },
  _id: { type: String, alias: "id", required: true, default: "nice-jobs" },
  companyId: { type: String, required: true },
  introVideoTitle: { type: String, required: true, default: "What is NICEJOBS?" },
  futureChapters: { type: String },
  mentorPractice: { type: String },
  introVideoFileId: { type: String },
  updatedByUserId: { type: String },
  updatedAt: { type: Date, required: true, default: Date.now },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPortalSetting, "company", "Organization", "companyId", "niceJobsPortalSettings");
link(NiceJobsPortalSetting, "introVideoFile", "NiceJobsContentFile", "introVideoFileId", "introVideoSetting", { one: true });
index(NiceJobsPortalSetting, ["introVideoFileId"], { unique: true });

export const NiceJobsPortalIntroduction = collection("NiceJobsPortalIntroduction", {
  _id: { type: String, alias: "id", required: true, default: randomUUID },
  companyId: { type: String, required: true },
  languageCode: { type: String, required: true },
  languageName: { type: String, required: true },
  title: { type: String, required: true, default: "Introduction to NICEJOBS" },
  draftAudioFileId: { type: String },
  draftAudioThumbnailFileId: { type: String },
  draftAudioDurationSeconds: { type: Int32 },
  draftVideoFileId: { type: String },
  draftVideoThumbnailFileId: { type: String },
  draftVideoDurationSeconds: { type: Int32 },
  publishedMediaFileId: { type: String },
  publishedMediaType: { type: String },
  publishedThumbnailFileId: { type: String },
  publishedDurationSeconds: { type: Int32 },
  publishedAt: { type: Date },
  updatedByUserId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
index(NiceJobsPortalIntroduction, ["companyId", "languageCode"], { unique: true });
index(NiceJobsPortalIntroduction, ["companyId", "languageName"], { unique: true });
index(NiceJobsPortalIntroduction, ["companyId", "publishedAt", "languageCode"]);

export const NiceJobsIntroPlaybackSession = collection("NiceJobsIntroPlaybackSession", {
  _id: { type: String, alias: "id", required: true, default: randomUUID },
  tokenHash: { type: String, required: true },
  languageCode: { type: String, required: true },
  mediaFileId: { type: String, required: true },
  durationSeconds: { type: Int32, required: true },
  status: { type: String, required: true, default: "PLAYING" },
  creditedSeconds: { type: Int32, required: true, default: 0 },
  lastPositionSeconds: { type: Double, required: true, default: 0 },
  lastHeartbeatAt: { type: Date, required: true, default: Date.now },
  expiresAt: { type: Date, required: true },
  completedAt: { type: Date },
  consumedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});
index(NiceJobsIntroPlaybackSession, ["tokenHash"], { unique: true });
index(NiceJobsIntroPlaybackSession, ["status", "expiresAt"]);

export const NiceJobsSopStep = collection("NiceJobsSopStep", {
  _id: { type: String, alias: "id", required: true, default: createId },
  versionId: { type: String, required: true },
  order: { type: Int32, required: true },
  title: { type: String, required: true },
  instruction: { type: String, required: true },
  checklist: { type: String },
  warning: { type: String },
  escalation: { type: String },
  resourceVersionId: { type: String },
  taskId: { type: String },
});
link(NiceJobsSopStep, "version", "NiceJobsKnowledgeVersion", "versionId", "steps");
link(NiceJobsSopStep, "resourceVersion", "NiceJobsKnowledgeVersion", "resourceVersionId", "referencingSteps");
link(NiceJobsSopStep, "task", "Task", "taskId", "sopSteps");
index(NiceJobsSopStep, ["versionId", "order"], { unique: true });

export const NiceJobsKnowledgeReceipt = collection("NiceJobsKnowledgeReceipt", {
  _id: { type: String, alias: "id", required: true, default: createId },
  versionId: { type: String, required: true },
  assignmentId: { type: String, required: true },
  actorUserId: { type: String, required: true },
  readAt: { type: Date },
  acknowledgedAt: { type: Date },
  archivedAt: { type: Date },
  evidenceReference: { type: String },
});
link(NiceJobsKnowledgeReceipt, "version", "NiceJobsKnowledgeVersion", "versionId", "receipts");
link(NiceJobsKnowledgeReceipt, "assignment", "NiceJobsAssignment", "assignmentId", "knowledgeReceipts");
link(NiceJobsKnowledgeReceipt, "actor", "User", "actorUserId", "knowledgeReceipts");
index(NiceJobsKnowledgeReceipt, ["versionId", "assignmentId"], { unique: true });
index(NiceJobsKnowledgeReceipt, ["assignmentId", "readAt", "acknowledgedAt", "archivedAt"]);

export const NiceJobsKnowledgeWorkLink = collection("NiceJobsKnowledgeWorkLink", {
  _id: { type: String, alias: "id", required: true, default: createId },
  versionId: { type: String, required: true },
  taskId: { type: String },
  leadId: { type: String },
  followupId: { type: String },
});
link(NiceJobsKnowledgeWorkLink, "version", "NiceJobsKnowledgeVersion", "versionId", "workLinks");
link(NiceJobsKnowledgeWorkLink, "task", "Task", "taskId", "knowledgeReferences");
link(NiceJobsKnowledgeWorkLink, "lead", "NiceJobsLead", "leadId", "knowledgeReferences");
link(NiceJobsKnowledgeWorkLink, "followup", "NiceJobsLeadFollowup", "followupId", "knowledgeReferences");
index(NiceJobsKnowledgeWorkLink, ["versionId", "taskId"], { unique: true });
index(NiceJobsKnowledgeWorkLink, ["versionId", "leadId"], { unique: true });
index(NiceJobsKnowledgeWorkLink, ["versionId", "followupId"], { unique: true });
index(NiceJobsKnowledgeWorkLink, ["taskId"]);
index(NiceJobsKnowledgeWorkLink, ["leadId"]);
index(NiceJobsKnowledgeWorkLink, ["followupId"]);
