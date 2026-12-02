import { collection, link, index, Int32, createId } from "../schema.mjs";

export const Integration = collection("Integration", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  creatorUserId: { type: String, required: true },
  name: { type: String, required: true },
  channel: { type: String, required: true },
  provider: { type: String, required: true },
  status: { type: String, required: true, default: "NOT_CONFIGURED" },
  enabled: { type: Boolean, required: true, default: false },
  configuration: { type: String, required: true },
  credentialReference: { type: String },
  version: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Integration, "organization", "Organization", "organizationId", "integrations");
link(Integration, "creator", "User", "creatorUserId", "integrations");
index(Integration, ["organizationId", "channel", "status"]);

export const CommunicationPolicy = collection("CommunicationPolicy", {
  projectId: { type: String },
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  name: { type: String, required: true },
  status: { type: String, required: true, default: "ACTIVE" },
  configuration: { type: String, required: true },
  controlPointId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CommunicationPolicy, "project", "Project", "projectId", "communicationPolicies");
link(CommunicationPolicy, "controlPoint", "ControlPoint", "controlPointId", "communicationPolicies");
link(CommunicationPolicy, "organization", "Organization", "organizationId", "communicationPolicies");
index(CommunicationPolicy, ["organizationId", "status"]);

export const CommunicationConsent = collection("CommunicationConsent", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  personId: { type: String, required: true },
  channel: { type: String, required: true },
  address: { type: String, required: true },
  status: { type: String, required: true },
  source: { type: String, required: true },
  recordedAt: { type: Date, required: true, default: Date.now },
  version: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CommunicationConsent, "organization", "Organization", "organizationId", "communicationConsents");
link(CommunicationConsent, "person", "Person", "personId", "communicationConsents");
index(CommunicationConsent, ["organizationId", "personId", "channel"], { unique: true });
index(CommunicationConsent, ["organizationId", "channel", "address"], { unique: true });

export const CommunicationTemplate = collection("CommunicationTemplate", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  ownerPersonId: { type: String, required: true },
  key: { type: String, required: true },
  name: { type: String, required: true },
  purpose: { type: String, required: true },
  channel: { type: String, required: true },
  subject: { type: String },
  body: { type: String, required: true },
  variables: { type: String, required: true },
  status: { type: String, required: true, default: "ACTIVE" },
  version: { type: Int32, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CommunicationTemplate, "organization", "Organization", "organizationId", "communicationTemplates");
link(CommunicationTemplate, "owner", "Person", "ownerPersonId", "communicationTemplates");
index(CommunicationTemplate, ["organizationId", "key", "version"], { unique: true });

export const CommunicationThread = collection("CommunicationThread", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  integrationId: { type: String, required: true },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  channel: { type: String, required: true },
  participants: { type: String, required: true },
  reference: { type: String, required: true },
  status: { type: String, required: true, default: "OPEN" },
  priority: { type: String, required: true, default: "NORMAL" },
  lastActivityAt: { type: Date, required: true, default: Date.now },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CommunicationThread, "organization", "Organization", "organizationId", "communicationThreads");
link(CommunicationThread, "project", "Project", "projectId", "communicationThreads");
link(CommunicationThread, "integration", "Integration", "integrationId", "threads");
index(CommunicationThread, ["reference"], { unique: true });
index(CommunicationThread, ["organizationId", "projectId", "lastActivityAt"]);

export const CommunicationMessage = collection("CommunicationMessage", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  threadId: { type: String, required: true },
  integrationId: { type: String, required: true },
  policyId: { type: String },
  consentId: { type: String, required: true },
  templateId: { type: String },
  requestId: { type: String },
  creatorUserId: { type: String },
  creatorPersonId: { type: String },
  siaId: { type: String },
  channel: { type: String, required: true },
  direction: { type: String, required: true },
  type: { type: String, required: true, default: "TEXT" },
  sender: { type: String, required: true },
  recipient: { type: String, required: true },
  subject: { type: String },
  content: { type: String, required: true },
  purpose: { type: String, required: true },
  category: { type: String, required: true },
  sensitivity: { type: String, required: true, default: "NORMAL" },
  status: { type: String, required: true, default: "APPROVAL_REQUIRED" },
  externalReference: { type: String },
  reference: { type: String, required: true },
  fingerprint: { type: String, required: true },
  approvalBinding: { type: String },
  attempts: { type: Int32, required: true, default: 0 },
  maxAttempts: { type: Int32, required: true, default: 3 },
  nextRetryAt: { type: Date },
  retryable: { type: Boolean, required: true, default: false },
  failureCode: { type: String },
  simulated: { type: Boolean, required: true, default: false },
  confirmedAt: { type: Date },
  sentAt: { type: Date },
  deliveredAt: { type: Date },
  readAt: { type: Date },
  version: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CommunicationMessage, "creatorPerson", "Person", "creatorPersonId", "communicationMessages");
link(CommunicationMessage, "sia", "SiaIdentity", "siaId", "communicationMessages");
link(CommunicationMessage, "organization", "Organization", "organizationId", "communicationMessages");
link(CommunicationMessage, "project", "Project", "projectId", "communicationMessages");
link(CommunicationMessage, "thread", "CommunicationThread", "threadId", "messages");
link(CommunicationMessage, "integration", "Integration", "integrationId", "messages");
link(CommunicationMessage, "policy", "CommunicationPolicy", "policyId", "messages");
link(CommunicationMessage, "consent", "CommunicationConsent", "consentId", "messages");
link(CommunicationMessage, "template", "CommunicationTemplate", "templateId", "messages");
link(CommunicationMessage, "request", "OperationalRequest", "requestId", "communicationMessage", { one: true });
link(CommunicationMessage, "creator", "User", "creatorUserId", "communicationMessages");
index(CommunicationMessage, ["requestId"], { unique: true });
index(CommunicationMessage, ["reference"], { unique: true });
index(CommunicationMessage, ["integrationId", "externalReference"], { unique: true });
index(CommunicationMessage, ["organizationId", "projectId", "status"]);
index(CommunicationMessage, ["status", "nextRetryAt"]);
index(CommunicationMessage, ["organizationId", "status", "createdAt"]);

export const IntegrationEvent = collection("IntegrationEvent", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  integrationId: { type: String, required: true },
  externalEventId: { type: String, required: true },
  type: { type: String, required: true },
  fingerprint: { type: String, required: true },
  status: { type: String, required: true },
  failureCode: { type: String },
  operationalEventId: { type: String },
  receivedAt: { type: Date, required: true, default: Date.now },
  occurredAt: { type: Date, required: true },
});
link(IntegrationEvent, "operationalEvent", "OperationalEvent", "operationalEventId", "integrationEvents");
link(IntegrationEvent, "organization", "Organization", "organizationId", "integrationEvents");
link(IntegrationEvent, "integration", "Integration", "integrationId", "events");
index(IntegrationEvent, ["integrationId", "externalEventId"], { unique: true });
index(IntegrationEvent, ["organizationId", "status", "receivedAt"]);

export const AutomationRule = collection("AutomationRule", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  ownerUserId: { type: String, required: true },
  ownerPersonId: { type: String, required: true },
  name: { type: String, required: true },
  enabled: { type: Boolean, required: true, default: false },
  trigger: { type: String, required: true },
  action: { type: String, required: true },
  condition: { type: String, required: true },
  version: { type: Int32, required: true, default: 0 },
  lifecycle: { type: String, required: true, default: "LEGACY" },
  description: { type: String },
  divisionId: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(AutomationRule, "ownerPerson", "Person", "ownerPersonId", "automationRules");
link(AutomationRule, "organization", "Organization", "organizationId", "automationRules");
link(AutomationRule, "owner", "User", "ownerUserId", "automationRules");
index(AutomationRule, ["organizationId", "enabled"]);

export const ScheduledJob = collection("ScheduledJob", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  ruleId: { type: String, required: true },
  type: { type: String, required: true, default: "AUTOMATION_SCAN" },
  timezone: { type: String, required: true, default: "UTC" },
  intervalMinutes: { type: Int32, required: true },
  maxRuns: { type: Int32, required: true },
  runs: { type: Int32, required: true, default: 0 },
  enabled: { type: Boolean, required: true, default: true },
  status: { type: String, required: true, default: "PENDING" },
  nextRunAt: { type: Date, required: true },
  lastRunAt: { type: Date },
  scanCursor: { type: String },
  scanStartedAt: { type: Date },
  scanRuleVersion: { type: Int32 },
  attempts: { type: Int32, required: true, default: 0 },
  maxAttempts: { type: Int32, required: true, default: 3 },
  failureCode: { type: String },
  version: { type: Int32, required: true, default: 0 },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(ScheduledJob, "organization", "Organization", "organizationId", "scheduledJobs");
link(ScheduledJob, "rule", "AutomationRule", "ruleId", "jobs");
index(ScheduledJob, ["organizationId", "enabled", "nextRunAt"]);

export const AutomationRun = collection("AutomationRun", {
  _id: { type: String, alias: "id", required: true, default: createId },
  ruleId: { type: String, required: true },
  reference: { type: String, required: true },
  fingerprint: { type: String, required: true },
  status: { type: String, required: true },
  resultId: { type: String },
  failureCode: { type: String },
  workflowVersionId: { type: String },
  sourceEventId: { type: String },
  correlationId: { type: String },
  actorUserId: { type: String },
  attempts: { type: Int32, required: true, default: 0 },
  maxAttempts: { type: Int32, required: true, default: 3 },
  nextRetryAt: { type: Date },
  failureClass: { type: String },
  startedAt: { type: Date },
  finishedAt: { type: Date },
  evidence: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(AutomationRun, "rule", "AutomationRule", "ruleId", "runs");
link(AutomationRun, "workflowVersion", "NiceJobsAutomationVersion", "workflowVersionId", "runs");
index(AutomationRun, ["reference"], { unique: true });
index(AutomationRun, ["ruleId", "status", "nextRetryAt", "_id"]);
index(AutomationRun, ["sourceEventId", "ruleId"]);

export const NiceJobsAutomationVersion = collection("NiceJobsAutomationVersion", {
  _id: { type: String, alias: "id", required: true, default: createId },
  ruleId: { type: String, required: true },
  number: { type: Int32, required: true },
  definition: { type: String, required: true },
  status: { type: String, required: true, default: "DRAFT" },
  reviewedByUserId: { type: String },
  reviewedByPersonId: { type: String },
  reviewedAt: { type: Date },
  publishedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsAutomationVersion, "rule", "AutomationRule", "ruleId", "versions");
index(NiceJobsAutomationVersion, ["ruleId", "number"], { unique: true });
index(NiceJobsAutomationVersion, ["ruleId", "status", "number"]);

export const NiceJobsOperationalException = collection("NiceJobsOperationalException", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  divisionId: { type: String, required: true },
  kind: { type: String, required: true },
  severity: { type: String, required: true },
  sourceType: { type: String, required: true },
  sourceId: { type: String, required: true },
  sourceKey: { type: String, required: true },
  sourceEventId: { type: String },
  ownerUserId: { type: String },
  status: { type: String, required: true, default: "OPEN" },
  nextAction: { type: String, required: true },
  resolutionEvidence: { type: String },
  acknowledgedByUserId: { type: String },
  acknowledgedAt: { type: Date },
  resolvedByUserId: { type: String },
  resolvedAt: { type: Date },
  revision: { type: Int32, required: true, default: 0 },
  detectedAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
index(NiceJobsOperationalException, ["companyId", "sourceKey"], { unique: true });
index(NiceJobsOperationalException, ["companyId", "divisionId", "status", "detectedAt", "_id"]);
index(NiceJobsOperationalException, ["ownerUserId", "status", "_id"]);

export const CommunicationRateBucket = collection("CommunicationRateBucket", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  key: { type: String, required: true },
  count: { type: Int32, required: true, default: 0 },
  expiresAt: { type: Date, required: true },
});
link(CommunicationRateBucket, "organization", "Organization", "organizationId", "communicationRateBuckets");
index(CommunicationRateBucket, ["key"], { unique: true });
index(CommunicationRateBucket, ["expiresAt"]);
