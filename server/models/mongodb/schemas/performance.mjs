import { collection, link, index, Int32, createId } from "../schema.mjs";

export const NiceJobsPerformanceFramework = collection("NiceJobsPerformanceFramework", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  divisionId: { type: String, required: true },
  jobVersionId: { type: String, required: true },
  name: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPerformanceFramework, "company", "Organization", "companyId", "performanceFrameworks");
link(NiceJobsPerformanceFramework, "division", "Organization", "divisionId", "divisionPerformanceFrameworks");
link(NiceJobsPerformanceFramework, "jobVersion", "NiceJobsVersion", "jobVersionId", "performanceFrameworks");
index(NiceJobsPerformanceFramework, ["companyId", "divisionId", "jobVersionId", "_id"]);

export const NiceJobsPerformanceVersion = collection("NiceJobsPerformanceVersion", {
  _id: { type: String, alias: "id", required: true, default: createId },
  frameworkId: { type: String, required: true },
  number: { type: Int32, required: true },
  revision: { type: Int32, required: true, default: 0 },
  status: { type: String, required: true, default: "DRAFT" },
  ownerUserId: { type: String, required: true },
  period: { type: String, required: true },
  timezone: { type: String, required: true },
  effectiveAt: { type: Date, required: true },
  definition: { type: String, required: true },
  publishedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPerformanceVersion, "framework", "NiceJobsPerformanceFramework", "frameworkId", "versions");
link(NiceJobsPerformanceVersion, "owner", "User", "ownerUserId", "performanceVersions");
index(NiceJobsPerformanceVersion, ["frameworkId", "number"], { unique: true });
index(NiceJobsPerformanceVersion, ["frameworkId", "status", "effectiveAt", "_id"]);

export const NiceJobsPerformanceSnapshot = collection("NiceJobsPerformanceSnapshot", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true },
  frameworkVersionId: { type: String, required: true },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  revision: { type: Int32, required: true, default: 0 },
  supersedesId: { type: String },
  correctionReason: { type: String },
  results: { type: String, required: true },
  status: { type: String, required: true },
  generatedByUserId: { type: String, required: true },
  generatedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPerformanceSnapshot, "assignment", "NiceJobsAssignment", "assignmentId", "performanceSnapshots");
link(NiceJobsPerformanceSnapshot, "frameworkVersion", "NiceJobsPerformanceVersion", "frameworkVersionId", "snapshots");
link(NiceJobsPerformanceSnapshot, "supersedes", "NiceJobsPerformanceSnapshot", "supersedesId", "correction", { one: true });
link(NiceJobsPerformanceSnapshot, "generatedBy", "User", "generatedByUserId", "performanceSnapshots");
index(NiceJobsPerformanceSnapshot, ["supersedesId"], { unique: true });
index(NiceJobsPerformanceSnapshot, ["assignmentId", "frameworkVersionId", "periodStart", "periodEnd", "revision"], { unique: true });
index(NiceJobsPerformanceSnapshot, ["assignmentId", "periodEnd", "_id"]);
index(NiceJobsPerformanceSnapshot, ["frameworkVersionId", "status", "periodEnd", "_id"]);

export const NiceJobsPerformanceReview = collection("NiceJobsPerformanceReview", {
  _id: { type: String, alias: "id", required: true, default: createId },
  snapshotId: { type: String, required: true },
  reviewerUserId: { type: String, required: true },
  feedback: { type: String, required: true },
  privateNote: { type: String },
  released: { type: Boolean, required: true, default: false },
  followup: { type: String },
  supportTaskId: { type: String },
  acknowledgedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPerformanceReview, "snapshot", "NiceJobsPerformanceSnapshot", "snapshotId", "reviews");
link(NiceJobsPerformanceReview, "reviewer", "User", "reviewerUserId", "performanceReviews");
link(NiceJobsPerformanceReview, "supportTask", "Task", "supportTaskId", "performanceSupportReviews");
index(NiceJobsPerformanceReview, ["snapshotId", "released", "_id"]);

export const NiceJobsPerformanceAttention = collection("NiceJobsPerformanceAttention", {
  _id: { type: String, alias: "id", required: true, default: createId },
  snapshotId: { type: String, required: true },
  metricKey: { type: String, required: true },
  status: { type: String, required: true, default: "OPEN" },
  revision: { type: Int32, required: true, default: 0 },
  reason: { type: String, required: true },
  resolution: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  resolvedAt: { type: Date },
});
link(NiceJobsPerformanceAttention, "snapshot", "NiceJobsPerformanceSnapshot", "snapshotId", "attention");
index(NiceJobsPerformanceAttention, ["snapshotId", "metricKey"], { unique: true });
index(NiceJobsPerformanceAttention, ["status", "snapshotId", "_id"]);

export const NiceJobsPip = collection("NiceJobsPip", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true },
  snapshotId: { type: String, required: true },
  managerId: { type: String, required: true },
  title: { type: String, required: true },
  reason: { type: String, required: true },
  workerMessage: { type: String, required: true },
  privateNote: { type: String },
  objectives: { type: String, required: true },
  supportActions: { type: String, required: true },
  startAt: { type: Date, required: true },
  reviewAt: { type: Date, required: true },
  status: { type: String, required: true, default: "DRAFT" },
  revision: { type: Int32, required: true, default: 0 },
  released: { type: Boolean, required: true, default: false },
  requiredAck: { type: Boolean, required: true, default: false },
  acknowledgedAt: { type: Date },
  outcome: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPip, "assignment", "NiceJobsAssignment", "assignmentId", "pips");
link(NiceJobsPip, "snapshot", "NiceJobsPerformanceSnapshot", "snapshotId", "pips");
link(NiceJobsPip, "manager", "Person", "managerId", "managedPips");
index(NiceJobsPip, ["assignmentId", "released", "status", "_id"]);
index(NiceJobsPip, ["managerId", "status", "reviewAt", "_id"]);

export const NiceJobsPipReview = collection("NiceJobsPipReview", {
  _id: { type: String, alias: "id", required: true, default: createId },
  pipId: { type: String, required: true },
  actorUserId: { type: String, required: true },
  kind: { type: String, required: true },
  progress: { type: String },
  comment: { type: String, required: true },
  privateNote: { type: String },
  evidence: { type: String, required: true },
  nextAction: { type: String },
  released: { type: Boolean, required: true, default: false },
  changeSnapshot: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPipReview, "pip", "NiceJobsPip", "pipId", "reviews");
link(NiceJobsPipReview, "actor", "User", "actorUserId", "pipReviews");
index(NiceJobsPipReview, ["pipId", "released", "_id"]);
