import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { createApplicationService } from "../services/nicejobs/applications";
import { createNiceJobsService } from "../services/nicejobs/service";

export async function checkPublicJobTemplate(db: PrismaClient, editorId: string, managerId: string, roleId: string, companyId: string, divisionId: string) {
  const jobs = createNiceJobsService(db);
  const applications = createApplicationService(db);
  const jobPermissions = ["nicejobs.job.create", "nicejobs.job.edit", "nicejobs.job.publish", "nicejobs.job.pause", "nicejobs.job.archive"];
  const permissions = (keys: string[]) => keys.map(key => ({ permission: { connect: { key } } }));
  const companyRole = await db.role.create({ data: { organizationId: companyId, name: "Job editor", key: "job-editor-test", permissions: { create: permissions(jobPermissions) } } });
  await db.membership.create({ data: { organizationId: companyId, personId: managerId, roles: { create: { roleId: companyRole.id } } } });
  for (const permission of permissions([...jobPermissions, "person.read"])) {
    await db.rolePermission.create({ data: { role: { connect: { id: roleId } }, ...permission } });
  }
  const candidateRole = await db.role.create({ data: { organizationId: divisionId, name: "Applicant", key: "posting-applicant-test",
    permissions: { create: permissions(["organization.read", "nicejobs.application.self"]) } } });
  const candidate = await db.user.create({ data: { email: "candidate-posting@example.invalid", person: { create: { displayName: "Candidate fixture",
    metadata: JSON.stringify({ niceJobsApplicant: { age: 24, education: "Graduate", location: "Test city", minutes: 60, experience: "", consent: "accepted" } }),
    memberships: { create: { organizationId: divisionId, roles: { create: { roleId: candidateRole.id } } } } } } } });

  const code = "BG-RUNNER";
  const basics = { title: "BG Runner", description: "Support day-to-day operations.", engagement: "FULL_TIME", divisionIds: [divisionId] };
  const draft = await jobs.create(editorId, { ...basics, code, visibility: "PUBLIC" });
  const change = (to: string, revision: number, id = draft.id) => jobs.changeJob(editorId, { id, to, revision, reason: "Publication regression test" });
  const listing = async () => (await applications.publicOpportunities({ kind: "jobs", code })).records.map(row => row.id);
  assert.deepEqual(await listing(), []);
  await assert.rejects(change("APPROVED", draft.revision), /Opportunity details are required/);
  const template = () => db.niceJobsTemplate.findUniqueOrThrow({ where: { id: draft.templateId } });
  await change("PENDING_VERIFICATION", draft.revision);
  await change("ARCHIVED", (await template()).revision);
  const restore = { id: draft.id, revision: (await template()).revision, reason: "Complete missing job details" };
  assert.ok((await jobs.detail(editorId, draft.id)).capabilities.unarchive);
  await assert.rejects(jobs.unarchive(candidate.id, restore));
  const restored = await jobs.unarchive(editorId, restore);
  assert.equal(restored.id, draft.id);
  assert.equal(restored.status, "DRAFT");
  assert.equal((await template()).code, code);
  await assert.rejects(jobs.unarchive(editorId, restore));
  const company = await db.companyProfile.findUniqueOrThrow({ where: { organizationId: companyId } });
  const terms = { legalEmployer: { organizationId: companyId, label: company.legalName, legalName: company.legalName, status: "CONFIRMED", evidence: "fixture" },
    divisionLabel: "Career Hub", divisionStatus: "CONFIRMED", employmentType: "EMPLOYEE", eligibility: "Applicants may apply",
    compensation: { status: "CONFIRMED", text: "Fixture employment terms" }, incentives: { status: "NOT_APPLICABLE" },
    location: { status: "CONFIRMED", text: "Test city" }, workArrangement: "ONSITE", reportingManager: { personId: managerId, roleLabel: "Manager" } };
  const ready = await jobs.edit(editorId, draft.id, restored.revision, { ...basics, configuration: { schemaVersion: 1, opportunity: terms } });
  await assert.rejects(change("PUBLISHED", ready.revision), /Approve/);
  await change("PENDING_VERIFICATION", ready.revision);
  await change("APPROVED", ready.revision + 1);
  assert.deepEqual(await listing(), []);
  await change("PUBLISHED", ready.revision + 2);
  assert.deepEqual(await listing(), [draft.id]);
  assert.deepEqual((await applications.opportunities(candidate.id, { versionId: draft.id })).records.map(row => row.id), [draft.id]);
  assert.ok((await applications.options(candidate.id, true, draft.id)).versions.some(v => v.id === draft.id));
  const application = await applications.create(candidate.id, { versionId: draft.id, divisionId });
  assert.equal((await applications.detail(candidate.id, application.reference, true)).canEdit, true);
  const saved = await applications.mutate(candidate.id, { action: "SAVE", reference: application.reference, revision: application.revision });
  const submitted = await applications.mutate(candidate.id, { action: "SUBMIT", reference: application.reference, revision: saved.revision, acceptApplicationTerms: true });
  assert.ok(submitted.applicationId);

  const newer = await jobs.newVersion(editorId, draft.id, (await template()).revision);
  await assert.rejects(applications.options(candidate.id, true, newer.id));
  assert.deepEqual(await listing(), [draft.id]);
  await change("APPROVED", newer.revision, newer.id);
  await change("PUBLISHED", newer.revision + 1, newer.id);
  assert.deepEqual(await listing(), [newer.id]);
  await change("PAUSED", (await template()).revision, newer.id);
  assert.deepEqual(await listing(), []);
  await assert.rejects(applications.create(candidate.id, { versionId: newer.id, divisionId }));
  await change("ARCHIVED", (await template()).revision, newer.id);
  const archivedRevision = (await template()).revision;
  await assert.rejects(jobs.unarchive(editorId, { ...restore, revision: archivedRevision }));
  const fresh = await jobs.unarchive(editorId, { ...restore, id: newer.id, revision: archivedRevision });
  assert.equal(fresh.number, newer.number + 1);
  assert.equal(fresh.templateId, newer.templateId);
  assert.equal(fresh.configuration, newer.configuration);
  assert.equal(fresh.status, "DRAFT");
  assert.equal((await template()).publishedVersionId, null);
  assert.ok((await db.niceJobsVersion.findUniqueOrThrow({ where: { id: newer.id } })).publishedAt);
  assert.deepEqual(await listing(), []);
  assert.equal(await db.auditEvent.count({ where: { action: "nicejobs.job.unarchived", entityId: { in: [draft.id, fresh.id] } } }), 2);
  const internal = await jobs.create(editorId, { ...basics, code: "INTERNAL-RUNNER", visibility: "INTERNAL" });
  await change("APPROVED", internal.revision, internal.id);
  await change("PUBLISHED", internal.revision + 1, internal.id);
  assert.deepEqual((await applications.publicOpportunities({ kind: "jobs", code: "INTERNAL-RUNNER" })).records, []);
  console.log("Verified custom job publication, version visibility, candidate submission, and paused and internal postings.");
}
