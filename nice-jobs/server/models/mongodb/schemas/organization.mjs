import { collection, link, index, Int32, Double, createId } from "../schema.mjs";
import { enums } from "../enums.mjs";

export const Organization = collection("Organization", {
  _id: { type: String, alias: "id", required: true, default: createId },
  type: { type: String, required: true, enum: enums.OrganizationType },
  name: { type: String, required: true },
  slug: { type: String, required: true },
  description: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  parentId: { type: String },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Organization, "parent", "Organization", "parentId", "children");
index(Organization, ["slug"], { unique: true });
index(Organization, ["type"]);
index(Organization, ["parentId"]);

export const GroupProfile = collection("GroupProfile", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(GroupProfile, "organization", "Organization", "organizationId", "group", { one: true, onDelete: "Cascade" });
index(GroupProfile, ["organizationId"], { unique: true });

export const CompanyProfile = collection("CompanyProfile", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  groupId: { type: String },
  legalName: { type: String },
  displayName: { type: String, required: true },
  shortName: { type: String },
  companyType: { type: String },
  country: { type: String },
  region: { type: String },
  description: { type: String },
  identifiers: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CompanyProfile, "organization", "Organization", "organizationId", "company", { one: true, onDelete: "Cascade" });
link(CompanyProfile, "group", "GroupProfile", "groupId", "companies");
index(CompanyProfile, ["organizationId"], { unique: true });
index(CompanyProfile, ["groupId"]);

export const CompanyRelationship = collection("CompanyRelationship", {
  _id: { type: String, alias: "id", required: true, default: createId },
  fromCompanyId: { type: String, required: true },
  toCompanyId: { type: String, required: true },
  relationship: { type: String, required: true },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(CompanyRelationship, "fromCompany", "CompanyProfile", "fromCompanyId", "relationshipsFrom");
link(CompanyRelationship, "toCompany", "CompanyProfile", "toCompanyId", "relationshipsTo");
index(CompanyRelationship, ["fromCompanyId", "toCompanyId", "relationship"], { unique: true });

export const OwnershipRelationship = collection("OwnershipRelationship", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  ownerPersonId: { type: String },
  ownerOrgId: { type: String },
  percentage: { type: Double },
  ownershipType: { type: String, required: true, default: "UNSPECIFIED" },
  notes: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  effectiveFrom: { type: Date },
  effectiveTo: { type: Date },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(OwnershipRelationship, "company", "CompanyProfile", "companyId", "ownerships");
link(OwnershipRelationship, "ownerPerson", "Person", "ownerPersonId", "ownerships");
link(OwnershipRelationship, "ownerOrg", "Organization", "ownerOrgId", "ownershipsAsOwner");
index(OwnershipRelationship, ["companyId"]);
index(OwnershipRelationship, ["ownerPersonId"]);
index(OwnershipRelationship, ["ownerOrgId"]);

export const DepartmentProfile = collection("DepartmentProfile", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(DepartmentProfile, "organization", "Organization", "organizationId", "department", { one: true, onDelete: "Cascade" });
index(DepartmentProfile, ["organizationId"], { unique: true });

export const TeamProfile = collection("TeamProfile", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(TeamProfile, "organization", "Organization", "organizationId", "team", { one: true, onDelete: "Cascade" });
index(TeamProfile, ["organizationId"], { unique: true });

export const Brand = collection("Brand", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  parentBrandId: { type: String },
  name: { type: String, required: true },
  slug: { type: String, required: true },
  description: { type: String },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  website: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Brand, "organization", "Organization", "organizationId", "brands");
link(Brand, "parentBrand", "Brand", "parentBrandId", "childBrands");
index(Brand, ["organizationId", "slug"], { unique: true });
index(Brand, ["parentBrandId"]);

export const Product = collection("Product", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  divisionId: { type: String },
  brandId: { type: String },
  name: { type: String, required: true },
  slug: { type: String, required: true },
  description: { type: String },
  type: { type: String, required: true, default: "PRODUCT" },
  lifecycle: { type: String, required: true, default: "CONCEPT" },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Product, "division", "Organization", "divisionId", "divisionProducts");
link(Product, "organization", "Organization", "organizationId", "products");
link(Product, "brand", "Brand", "brandId", "products", { onDelete: "SetNull" });
index(Product, ["organizationId", "slug"], { unique: true });

export const Project = collection("Project", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  programId: { type: String },
  productId: { type: String },
  brandId: { type: String },
  ownerPersonId: { type: String },
  accountablePersonId: { type: String },
  completionDate: { type: Date },
  health: { type: String, required: true, default: "UNKNOWN" },
  priority: { type: String, required: true, default: "NORMAL" },
  startDate: { type: Date },
  targetDate: { type: Date },
  name: { type: String, required: true },
  slug: { type: String, required: true },
  description: { type: String },
  status: { type: String, required: true, enum: enums.ProjectStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Project, "program", "Program", "programId", "projects");
link(Project, "brand", "Brand", "brandId", "projects", { onDelete: "SetNull" });
link(Project, "owner", "Person", "ownerPersonId", "projects");
link(Project, "accountable", "Person", "accountablePersonId", "accountableProjects");
link(Project, "organization", "Organization", "organizationId", "projects");
link(Project, "product", "Product", "productId", "projects", { onDelete: "SetNull" });
index(Project, ["organizationId", "slug"], { unique: true });

export const ExecutiveRecord = collection("ExecutiveRecord", {
  _id: { type: String, alias: "id", required: true, default: createId },
  kind: { type: String, required: true },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  ownerPersonId: { type: String, required: true },
  title: { type: String, required: true },
  status: { type: String, required: true },
  payload: { type: String, required: true },
  sourceKey: { type: String, required: true },
  version: { type: Int32, required: true, default: 0 },
  dueAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(ExecutiveRecord, "organization", "Organization", "organizationId", "executiveRecords");
link(ExecutiveRecord, "project", "Project", "projectId", "executiveRecords");
link(ExecutiveRecord, "owner", "Person", "ownerPersonId", "executiveRecords");
index(ExecutiveRecord, ["sourceKey"], { unique: true });
index(ExecutiveRecord, ["organizationId", "kind", "status"]);
index(ExecutiveRecord, ["projectId", "kind", "status"]);
index(ExecutiveRecord, ["dueAt"]);

export const ExecutiveHistory = collection("ExecutiveHistory", {
  _id: { type: String, alias: "id", required: true, default: createId },
  recordId: { type: String, required: true },
  actorUserId: { type: String, required: true },
  fromStatus: { type: String },
  toStatus: { type: String, required: true },
  reason: { type: String, required: true },
  observation: { type: Double },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(ExecutiveHistory, "record", "ExecutiveRecord", "recordId", "history");
link(ExecutiveHistory, "actor", "User", "actorUserId", "executiveHistory");
index(ExecutiveHistory, ["recordId", "createdAt"]);

export const Goal = collection("Goal", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  programId: { type: String },
  projectId: { type: String },
  productId: { type: String },
  ownerPersonId: { type: String },
  accountablePersonId: { type: String },
  parentGoalId: { type: String },
  startDate: { type: Date },
  completionDate: { type: Date },
  progressMode: { type: String, required: true, default: "MANUAL" },
  description: { type: String },
  priority: { type: String, required: true, default: "NORMAL" },
  targetDate: { type: Date },
  progress: { type: Double, required: true, default: 0 },
  title: { type: String, required: true },
  status: { type: String, required: true, enum: enums.GoalStatus, default: "DRAFT" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Goal, "program", "Program", "programId", "goals");
link(Goal, "product", "Product", "productId", "goals", { onDelete: "SetNull" });
link(Goal, "owner", "Person", "ownerPersonId", "goals");
link(Goal, "accountable", "Person", "accountablePersonId", "accountableGoals");
link(Goal, "parentGoal", "Goal", "parentGoalId", "childGoals");
link(Goal, "organization", "Organization", "organizationId", "goals");
link(Goal, "project", "Project", "projectId", "goals", { onDelete: "SetNull" });

export const Task = collection("Task", {
  niceJobsAssignmentId: { type: String },
  evidenceRequired: { type: Boolean, required: true, default: false },
  revision: { type: Int32, required: true, default: 0 },
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  goalId: { type: String },
  milestoneId: { type: String },
  description: { type: String },
  priority: { type: String, required: true, default: "NORMAL" },
  ownerPersonId: { type: String },
  assigneePersonId: { type: String },
  creatorPersonId: { type: String },
  startDate: { type: Date },
  dueDate: { type: Date },
  completionDate: { type: Date },
  estimatedHours: { type: Double },
  title: { type: String, required: true },
  status: { type: String, required: true, enum: enums.TaskStatus, default: "TODO" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Task, "niceJobsAssignment", "NiceJobsAssignment", "niceJobsAssignmentId", "tasks");
link(Task, "milestone", "Milestone", "milestoneId", "tasks");
link(Task, "owner", "Person", "ownerPersonId", "ownedTasks");
link(Task, "assignee", "Person", "assigneePersonId", "assignedTasks");
link(Task, "creator", "Person", "creatorPersonId", "createdTasks");
link(Task, "organization", "Organization", "organizationId", "tasks");
link(Task, "project", "Project", "projectId", "tasks", { onDelete: "SetNull" });
link(Task, "goal", "Goal", "goalId", "tasks", { onDelete: "SetNull" });
index(Task, ["organizationId", "projectId"]);
index(Task, ["assigneePersonId", "dueDate"]);
index(Task, ["organizationId", "status", "dueDate"]);
index(Task, ["niceJobsAssignmentId", "assigneePersonId", "status", "_id"]);

export const Milestone = collection("Milestone", {
  _id: { type: String, alias: "id", required: true, default: createId },
  projectId: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String },
  status: { type: String, required: true, enum: enums.ProjectStatus, default: "PLANNED" },
  priority: { type: String, required: true, default: "NORMAL" },
  ownerPersonId: { type: String },
  targetDate: { type: Date },
  completionDate: { type: Date },
  sequence: { type: Int32, required: true, default: 0 },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Milestone, "project", "Project", "projectId", "milestones");
link(Milestone, "owner", "Person", "ownerPersonId", "milestones");
index(Milestone, ["projectId", "sequence"]);

export const TaskDependency = collection("TaskDependency", {
  _id: { type: String, alias: "id", required: true, default: createId },
  taskId: { type: String, required: true },
  prerequisiteId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(TaskDependency, "task", "Task", "taskId", "prerequisites");
link(TaskDependency, "prerequisite", "Task", "prerequisiteId", "dependents");
index(TaskDependency, ["taskId", "prerequisiteId"], { unique: true });
index(TaskDependency, ["prerequisiteId"]);

export const ProgressUpdate = collection("ProgressUpdate", {
  _id: { type: String, alias: "id", required: true, default: createId },
  goalId: { type: String, required: true },
  value: { type: Double, required: true },
  actorPersonId: { type: String, required: true },
  reason: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(ProgressUpdate, "goal", "Goal", "goalId", "progressUpdates");
link(ProgressUpdate, "actor", "Person", "actorPersonId", "progressUpdates");
index(ProgressUpdate, ["goalId", "createdAt"]);

export const ExecutionBlocker = collection("ExecutionBlocker", {
  niceJobsLeadId: { type: String },
  niceJobsAssignmentId: { type: String },
  reporterUserId: { type: String },
  reason: { type: String },
  revision: { type: Int32, required: true, default: 0 },
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  projectId: { type: String },
  taskId: { type: String },
  goalId: { type: String },
  description: { type: String, required: true },
  ownerPersonId: { type: String },
  dependencyTaskId: { type: String },
  expectedResolution: { type: Date },
  status: { type: String, required: true, default: "OPEN" },
  resolvedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(ExecutionBlocker, "niceJobsLead", "NiceJobsLead", "niceJobsLeadId", "blockers");
link(ExecutionBlocker, "niceJobsAssignment", "NiceJobsAssignment", "niceJobsAssignmentId", "blockers");
link(ExecutionBlocker, "reporter", "User", "reporterUserId", "reportedBlockers");
link(ExecutionBlocker, "organization", "Organization", "organizationId", "blockers");
link(ExecutionBlocker, "project", "Project", "projectId", "blockers");
link(ExecutionBlocker, "task", "Task", "taskId", "blockers");
link(ExecutionBlocker, "goal", "Goal", "goalId", "blockers");
link(ExecutionBlocker, "owner", "Person", "ownerPersonId", "blockers");
link(ExecutionBlocker, "dependency", "Task", "dependencyTaskId", "blockingRecords");
index(ExecutionBlocker, ["organizationId", "status"]);
index(ExecutionBlocker, ["niceJobsAssignmentId", "status", "_id"]);

export const ReportingRelationship = collection("ReportingRelationship", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  personId: { type: String, required: true },
  managerPersonId: { type: String, required: true },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  startDate: { type: Date },
  endDate: { type: Date },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(ReportingRelationship, "organization", "Organization", "organizationId", "reporting");
link(ReportingRelationship, "person", "Person", "personId", "reportsFrom");
link(ReportingRelationship, "manager", "Person", "managerPersonId", "reportsTo");
index(ReportingRelationship, ["organizationId", "personId", "managerPersonId"], { unique: true });
index(ReportingRelationship, ["organizationId"]);

export const Responsibility = collection("Responsibility", {
  _id: { type: String, alias: "id", required: true, default: createId },
  organizationId: { type: String, required: true },
  personId: { type: String, required: true },
  projectId: { type: String },
  productId: { type: String },
  goalId: { type: String },
  taskId: { type: String },
  milestoneId: { type: String },
  programId: { type: String },
  batchId: { type: String },
  locationId: { type: String },
  teamId: { type: String },
  kind: { type: String, required: true, default: "RESPONSIBLE" },
  title: { type: String, required: true },
  status: { type: String, required: true, enum: enums.LifecycleStatus, default: "ACTIVE" },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Responsibility, "organization", "Organization", "organizationId", "responsibilities");
link(Responsibility, "person", "Person", "personId", "responsibilities");
link(Responsibility, "project", "Project", "projectId", "responsibilities");
link(Responsibility, "product", "Product", "productId", "responsibilities");
link(Responsibility, "goal", "Goal", "goalId", "responsibilities");
link(Responsibility, "task", "Task", "taskId", "responsibilities");
link(Responsibility, "milestone", "Milestone", "milestoneId", "responsibilities");
link(Responsibility, "program", "Program", "programId", "responsibilities");
link(Responsibility, "batch", "Batch", "batchId", "responsibilities");
link(Responsibility, "location", "Location", "locationId", "responsibilities");
link(Responsibility, "team", "Organization", "teamId", "responsibleTeams");
index(Responsibility, ["organizationId"]);
index(Responsibility, ["personId"]);

export const Program = collection("Program", {
  writeSequence: { type: Int32, required: true, default: 0 },
  _id: { type: String, alias: "id", required: true, default: createId },
  companyOrganizationId: { type: String, required: true },
  organizationId: { type: String, required: true },
  name: { type: String, required: true },
  slug: { type: String, required: true },
  description: { type: String },
  kind: { type: String, required: true, default: "PROGRAM" },
  status: { type: String, required: true, default: "DRAFT" },
  durationDays: { type: Int32 },
  capacity: { type: Int32 },
  priceMinor: { type: Int32 },
  currency: { type: String },
  brandId: { type: String },
  productId: { type: String },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Program, "company", "Organization", "companyOrganizationId", "companyPrograms");
link(Program, "division", "Organization", "organizationId", "programs");
link(Program, "brand", "Brand", "brandId", "programs");
link(Program, "product", "Product", "productId", "programs");
index(Program, ["companyOrganizationId", "slug"], { unique: true });
index(Program, ["organizationId", "status"]);

export const Batch = collection("Batch", {
  _id: { type: String, alias: "id", required: true, default: createId },
  programId: { type: String, required: true },
  name: { type: String, required: true },
  status: { type: String, required: true, default: "PLANNED" },
  startDate: { type: Date },
  endDate: { type: Date },
  capacity: { type: Int32 },
  locationId: { type: String },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Batch, "program", "Program", "programId", "batches");
link(Batch, "location", "Location", "locationId", "batches");
index(Batch, ["programId", "status", "startDate"]);

export const Location = collection("Location", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyOrganizationId: { type: String, required: true },
  organizationId: { type: String, required: true },
  name: { type: String, required: true },
  type: { type: String, required: true, default: "OTHER" },
  status: { type: String, required: true, default: "PLANNED" },
  address: { type: String },
  city: { type: String },
  region: { type: String },
  country: { type: String },
  postalCode: { type: String },
  metadata: { type: String },
  createdAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
});
link(Location, "company", "Organization", "companyOrganizationId", "companyLocations");
link(Location, "organization", "Organization", "organizationId", "locations");
index(Location, ["companyOrganizationId", "organizationId", "status"]);
