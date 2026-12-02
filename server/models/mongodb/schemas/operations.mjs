import { collection, link, index, Int32, Double, createId } from "../schema.mjs";
import { enums } from "../enums.mjs";

export const SiaIdentity = collection("SiaIdentity", {
  _id: { type: String, alias: "id", required: true, default: createId },
  name: { type: String, required: true, default: "SIA" },
  title: { type: String, required: true, default: "MAXPASE GROUP Virtual CEO" },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  description: { type: String },
  configuration: { type: String },
  configurationVersion: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});

export const SiaRoleAssignment = collection("SiaRoleAssignment", {
  _id: { type: String, alias: "id", required: true, default: createId },
  siaId: { type: String, required: true },
  organizationId: { type: String, required: true },
  roleId: { type: String, required: true },
  includeDescendants: { type: Boolean, required: true, default: false },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(SiaRoleAssignment, "sia", "SiaIdentity", "siaId", "roleAssignments");
link(SiaRoleAssignment, "organization", "Organization", "organizationId", "siaRoles");
link(SiaRoleAssignment, "role", "Role", "roleId", "siaAssignments");
index(SiaRoleAssignment, ["siaId", "organizationId", "roleId"], { unique: true });

export const SiaContext = collection("SiaContext", {
  _id: { type: String, alias: "id", required: true, default: createId },
  siaId: { type: String, required: true },
  organizationId: { type: String },
  key: { type: String, required: true },
  value: { type: String, required: true },
  category: { type: String, required: true, default: "LEGACY" },
  status: { type: String, required: true, default: "DRAFT" },
  projectId: { type: String },
  sourceType: { type: String },
  sourceId: { type: String },
  ownerPersonId: { type: String },
  confidence: { type: Double },
  reviewAt: { type: Date },
  expiresAt: { type: Date },
  version: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(SiaContext, "sia", "SiaIdentity", "siaId", "contexts", { onDelete: "Cascade" });
link(SiaContext, "organization", "Organization", "organizationId", "siaContexts");
link(SiaContext, "project", "Project", "projectId", "siaMemories");
link(SiaContext, "owner", "Person", "ownerPersonId", "siaMemories");
index(SiaContext, ["siaId", "organizationId", "key"], { unique: true });
index(SiaContext, ["siaId", "organizationId", "category", "status"]);
index(SiaContext, ["siaId", "organizationId", "status", "updatedAt"]);

export const SiaRun = collection("SiaRun", {
  _id: { type: String, alias: "id", required: true, default: createId },
  siaId: { type: String, required: true },
  userId: { type: String, required: true },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  idempotencyKey: { type: String, required: true },
  fingerprint: { type: String, required: true },
  intent: { type: String, required: true },
  toolKey: { type: String },
  provider: { type: String, required: true },
  model: { type: String },
  status: { type: String, required: true, default: "PENDING" },
  failureCode: { type: String },
  latencyMs: { type: Int32 },
  inputTokens: { type: Int32 },
  outputTokens: { type: Int32 },
  estimatedCost: { type: Double },
  rationale: { type: String },
  conversationPrompt: { type: String },
  conversationResponse: { type: String },
  conversationContext: { type: String },
  auditId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(SiaRun, "sia", "SiaIdentity", "siaId", "runs");
link(SiaRun, "user", "User", "userId", "siaRuns");
link(SiaRun, "organization", "Organization", "organizationId", "siaRuns");
link(SiaRun, "project", "Project", "projectId", "siaRuns");
link(SiaRun, "audit", "AuditEvent", "auditId", "siaRuns");
index(SiaRun, ["userId", "siaId", "idempotencyKey"], { unique: true });
index(SiaRun, ["siaId", "organizationId", "createdAt"]);
index(SiaRun, ["userId", "conversationContext", "createdAt"]);

export const SiaAction = collection("SiaAction", {
  _id: { type: String, alias: "id", required: true, default: createId },
  siaId: { type: String, required: true },
  requesterUserId: { type: String, required: true },
  requesterPersonId: { type: String, required: true },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  toolKey: { type: String, required: true },
  parameters: { type: String, required: true },
  reason: { type: String, required: true },
  risk: { type: String, required: true },
  status: { type: String, required: true, default: "PROPOSED" },
  authorization: { type: String, required: true, default: "PENDING" },
  approvalRequired: { type: Boolean, required: true, default: true },
  requestId: { type: String },
  resultId: { type: String },
  verificationStatus: { type: String, required: true, default: "NOT_RUN" },
  failureCode: { type: String },
  idempotencyKey: { type: String, required: true },
  fingerprint: { type: String, required: true },
  version: { type: Int32, required: true, default: 0 },
  auditId: { type: String },
  executedAt: { type: Date },
  verifiedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(SiaAction, "sia", "SiaIdentity", "siaId", "actions");
link(SiaAction, "requester", "User", "requesterUserId", "siaActions");
link(SiaAction, "requesterPerson", "Person", "requesterPersonId", "siaActions");
link(SiaAction, "organization", "Organization", "organizationId", "siaActions");
link(SiaAction, "project", "Project", "projectId", "siaActions");
link(SiaAction, "request", "OperationalRequest", "requestId", "siaAction", { one: true });
link(SiaAction, "audit", "AuditEvent", "auditId", "siaActions");
index(SiaAction, ["requestId"], { unique: true });
index(SiaAction, ["requesterUserId", "siaId", "idempotencyKey"], { unique: true });
index(SiaAction, ["siaId", "organizationId", "status"]);

export const SiaTool = collection("SiaTool", {
  _id: { type: String, alias: "id", required: true, default: createId },
  siaId: { type: String, required: true },
  key: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String },
  permissionKey: { type: String },
  enabled: { type: Boolean, required: true, default: false },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(SiaTool, "sia", "SiaIdentity", "siaId", "tools", { onDelete: "Cascade" });
index(SiaTool, ["siaId", "key"], { unique: true });

export const SiaApproval = collection("SiaApproval", {
  _id: { type: String, alias: "id", required: true, default: createId },
  siaId: { type: String },
  requestId: { type: String },
  stageIndex: { type: Int32, required: true, default: 0 },
  approverUserId: { type: String },
  decidedByUserId: { type: String },
  requiredPermission: { type: String, required: true, default: "approval.decide" },
  comment: { type: String },
  decidedAt: { type: Date },
  requestedByUserId: { type: String },
  action: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(SiaApproval, "sia", "SiaIdentity", "siaId", "approvals");
link(SiaApproval, "request", "OperationalRequest", "requestId", "approvals");
link(SiaApproval, "approver", "User", "approverUserId", "approvalAssignments");
link(SiaApproval, "decider", "User", "decidedByUserId", "decisions");
index(SiaApproval, ["requestId", "stageIndex", "approverUserId"], { unique: true });
index(SiaApproval, ["approverUserId", "status"]);

export const OperationalEvent = collection("OperationalEvent", {
  _id: { type: String, alias: "id", required: true, default: createId },
  eventType: { type: String, required: true },
  actorUserId: { type: String },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  entityType: { type: String, required: true },
  entityId: { type: String, required: true },
  status: { type: String, required: true, default: "SUCCEEDED" },
  reference: { type: String, required: true },
  correlationId: { type: String },
  metadata: { type: String },
  auditId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(OperationalEvent, "actor", "User", "actorUserId", "operationalEvents");
link(OperationalEvent, "organization", "Organization", "organizationId", "operationalEvents");
link(OperationalEvent, "audit", "AuditEvent", "auditId", "operationalEvent", { one: true });
index(OperationalEvent, ["reference"], { unique: true });
index(OperationalEvent, ["auditId"], { unique: true });
index(OperationalEvent, ["organizationId", "projectId", "createdAt"]);
index(OperationalEvent, ["organizationId", "status", "createdAt"]);

export const WorkflowDefinition = collection("WorkflowDefinition", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  scopeKey: { type: String, required: true },
  key: { type: String, required: true },
  version: { type: Int32, required: true },
  name: { type: String, required: true },
  description: { type: String },
  status: { type: String, required: true, default: "DRAFT" },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(WorkflowDefinition, "organization", "Organization", "organizationId", "workflowDefinitions");
index(WorkflowDefinition, ["organizationId", "scopeKey", "key", "version"], { unique: true });

export const WorkflowState = collection("WorkflowState", {
  _id: { type: String, alias: "id", required: true, default: createId },
  definitionId: { type: String, required: true },
  key: { type: String, required: true },
  name: { type: String, required: true },
  initial: { type: Boolean, required: true, default: false },
  terminal: { type: Boolean, required: true, default: false },
});
link(WorkflowState, "definition", "WorkflowDefinition", "definitionId", "states", { onDelete: "Cascade" });
index(WorkflowState, ["definitionId", "key"], { unique: true });

export const WorkflowTransition = collection("WorkflowTransition", {
  _id: { type: String, alias: "id", required: true, default: createId },
  definitionId: { type: String, required: true },
  key: { type: String, required: true },
  fromStateId: { type: String, required: true },
  toStateId: { type: String, required: true },
  requiredPermission: { type: String, required: true },
  requireReason: { type: Boolean, required: true, default: false },
  controlPointId: { type: String },
});
link(WorkflowTransition, "definition", "WorkflowDefinition", "definitionId", "transitions", { onDelete: "Cascade" });
link(WorkflowTransition, "fromState", "WorkflowState", "fromStateId", "fromTransitions");
link(WorkflowTransition, "toState", "WorkflowState", "toStateId", "toTransitions");
link(WorkflowTransition, "controlPoint", "ControlPoint", "controlPointId", "transitions");
index(WorkflowTransition, ["definitionId", "key"], { unique: true });

export const WorkflowInstance = collection("WorkflowInstance", {
  _id: { type: String, alias: "id", required: true, default: createId },
  definitionId: { type: String, required: true },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  title: { type: String, required: true },
  creatorUserId: { type: String, required: true },
  currentStateId: { type: String, required: true },
  version: { type: Int32, required: true, default: 0 },
  status: { type: String, required: true, default: "PENDING" },
  idempotencyKey: { type: String, required: true },
  fingerprint: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(WorkflowInstance, "definition", "WorkflowDefinition", "definitionId", "instances");
link(WorkflowInstance, "organization", "Organization", "organizationId", "workflowInstances");
link(WorkflowInstance, "creator", "User", "creatorUserId", "workflowInstances");
link(WorkflowInstance, "currentState", "WorkflowState", "currentStateId", "instances");
index(WorkflowInstance, ["creatorUserId", "idempotencyKey"], { unique: true });
index(WorkflowInstance, ["organizationId", "projectId", "status"]);

export const WorkflowHistory = collection("WorkflowHistory", {
  _id: { type: String, alias: "id", required: true, default: createId },
  instanceId: { type: String, required: true },
  transitionId: { type: String, required: true },
  actorUserId: { type: String, required: true },
  fromState: { type: String, required: true },
  toState: { type: String, required: true },
  reason: { type: String },
  instanceVersion: { type: Int32, required: true },
  idempotencyKey: { type: String, required: true },
  fingerprint: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(WorkflowHistory, "instance", "WorkflowInstance", "instanceId", "history");
link(WorkflowHistory, "transition", "WorkflowTransition", "transitionId", "history");
link(WorkflowHistory, "actor", "User", "actorUserId", "workflowHistory");
index(WorkflowHistory, ["instanceId", "idempotencyKey"], { unique: true });
index(WorkflowHistory, ["instanceId", "instanceVersion"], { unique: true });

export const ControlPoint = collection("ControlPoint", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  name: { type: String, required: true },
  kind: { type: String, required: true },
  requiredPermission: { type: String, required: true },
  allowSelfApproval: { type: Boolean, required: true, default: false },
  status: { type: String, required: true, default: "ACTIVE" },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(ControlPoint, "organization", "Organization", "organizationId", "controlPoints");

export const ApprovalRule = collection("ApprovalRule", {
  _id: { type: String, alias: "id", required: true, default: createId },
  controlPointId: { type: String, required: true },
  stageIndex: { type: Int32, required: true },
  approverUserId: { type: String, required: true },
  requiredPermission: { type: String, required: true },
});
link(ApprovalRule, "controlPoint", "ControlPoint", "controlPointId", "rules");
link(ApprovalRule, "approver", "User", "approverUserId", "approvalRules");
index(ApprovalRule, ["controlPointId", "stageIndex", "approverUserId"], { unique: true });

export const OperationalRequest = collection("OperationalRequest", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  type: { type: String, required: true, default: "GENERAL" },
  title: { type: String, required: true },
  description: { type: String },
  requesterUserId: { type: String, required: true },
  controlPointId: { type: String, required: true },
  workflowInstanceId: { type: String },
  instanceVersion: { type: Int32 },
  siaId: { type: String },
  toolKey: { type: String },
  payload: { type: String },
  status: { type: String, required: true, default: "DRAFT" },
  expiresAt: { type: Date },
  decidedAt: { type: Date },
  idempotencyKey: { type: String, required: true },
  fingerprint: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(OperationalRequest, "organization", "Organization", "organizationId", "operationalRequests");
link(OperationalRequest, "requester", "User", "requesterUserId", "requests");
link(OperationalRequest, "controlPoint", "ControlPoint", "controlPointId", "requests");
link(OperationalRequest, "workflowInstance", "WorkflowInstance", "workflowInstanceId", "requests");
index(OperationalRequest, ["requesterUserId", "idempotencyKey"], { unique: true });
index(OperationalRequest, ["organizationId", "projectId", "status"]);

export const ControlCheck = collection("ControlCheck", {
  _id: { type: String, alias: "id", required: true, default: createId },
  controlPointId: { type: String, required: true },
  instanceId: { type: String, required: true },
  instanceVersion: { type: Int32, required: true },
  actorUserId: { type: String, required: true },
  status: { type: String, required: true },
  reason: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(ControlCheck, "controlPoint", "ControlPoint", "controlPointId", "checks");
link(ControlCheck, "instance", "WorkflowInstance", "instanceId", "checks");
link(ControlCheck, "actor", "User", "actorUserId", "controlChecks");
index(ControlCheck, ["controlPointId", "instanceId", "instanceVersion"], { unique: true });

export const Notification = collection("Notification", {
  _id: { type: String, alias: "id", required: true, default: createId },
  recipientUserId: { type: String, required: true },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  priority: { type: String, required: true, default: "NORMAL" },
  reference: { type: String, required: true },
  readAt: { type: Date },
  expiresAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(Notification, "recipient", "User", "recipientUserId", "notifications");
link(Notification, "organization", "Organization", "organizationId", "notifications");
index(Notification, ["recipientUserId", "reference"], { unique: true });
index(Notification, ["recipientUserId", "readAt"]);

export const NotificationPreference = collection("NotificationPreference", {
  _id: { type: String, alias: "id", required: true, default: createId },
  userId: { type: String, required: true },
  type: { type: String, required: true },
  channel: { type: String, required: true },
  enabled: { type: Boolean, required: true, default: true },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(NotificationPreference, "user", "User", "userId", "notificationPreferences", { onDelete: "Cascade" });
index(NotificationPreference, ["userId", "type", "channel"], { unique: true });

export const Reminder = collection("Reminder", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  recipientUserId: { type: String, required: true },
  remindAt: { type: Date, required: true },
  reason: { type: String, required: true },
  status: { type: String, required: true, default: "PENDING" },
  completedAt: { type: Date },
  failureCode: { type: String },
  reference: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Reminder, "organization", "Organization", "organizationId", "reminders");
link(Reminder, "recipient", "User", "recipientUserId", "reminders");
index(Reminder, ["organizationId", "reference"], { unique: true });

export const RecurringWork = collection("RecurringWork", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  ownerUserId: { type: String, required: true },
  title: { type: String, required: true },
  kind: { type: String, required: true },
  definitionId: { type: String },
  template: { type: String },
  frequency: { type: String, required: true },
  interval: { type: Int32, required: true, default: 1 },
  timezone: { type: String, required: true, default: "UTC" },
  startAt: { type: Date, required: true },
  nextRunAt: { type: Date, required: true },
  occurrences: { type: Int32, required: true, default: 0 },
  maxOccurrences: { type: Int32, required: true },
  until: { type: Date },
  status: { type: String, required: true, default: "ACTIVE" },
  failureCode: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(RecurringWork, "organization", "Organization", "organizationId", "recurringWork");
link(RecurringWork, "owner", "User", "ownerUserId", "recurringWork");
link(RecurringWork, "definition", "WorkflowDefinition", "definitionId", "recurringWork");

export const RecurringOccurrence = collection("RecurringOccurrence", {
  _id: { type: String, alias: "id", required: true, default: createId },
  recurringWorkId: { type: String, required: true },
  scheduledAt: { type: Date, required: true },
  status: { type: String, required: true },
  resultResourceId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(RecurringOccurrence, "recurringWork", "RecurringWork", "recurringWorkId", "runs");
index(RecurringOccurrence, ["recurringWorkId", "scheduledAt"], { unique: true });

export const Escalation = collection("Escalation", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  trigger: { type: String, required: true },
  level: { type: Int32, required: true },
  responsibleUserId: { type: String, required: true },
  reason: { type: String, required: true },
  status: { type: String, required: true, default: "OPEN" },
  resolvedAt: { type: Date },
  reference: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Escalation, "organization", "Organization", "organizationId", "escalations");
link(Escalation, "responsible", "User", "responsibleUserId", "escalations");
index(Escalation, ["organizationId", "reference"], { unique: true });

export const NiceJobsSupportRequest = collection("NiceJobsSupportRequest", {
  assignedToUserId: { type: String },
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  userId: { type: String, required: true },
  requestKey: { type: String, required: true },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  status: { type: String, required: true, default: "OPEN" },
  response: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
index(NiceJobsSupportRequest, ["companyId", "userId", "requestKey"], { unique: true });
index(NiceJobsSupportRequest, ["companyId", "status", "createdAt"]);
