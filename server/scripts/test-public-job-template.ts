import { randomUUID } from "node:crypto";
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

  const postingKey = randomUUID();
  const posting = { intent: "draft", postingKey, revision: 0, title: "Single-page job", divisionId, engagement: "FULL_TIME", description: "",
    terms: { workArrangement: "REMOTE", location: "India", eligibility: "Experience supporting applicants", compensation: "INR 30,000 per month", incentives: "" } };
  const postedCode = "POST-" + postingKey.replaceAll("-", "").slice(0, 16).toUpperCase();
  const postedIds = async () => (await applications.publicOpportunities({ kind: "jobs", code: postedCode })).records.map(row => row.id);
  await assert.rejects(jobs.savePosting(candidate.id, posting));
  await assert.rejects(jobs.savePosting(editorId, { ...posting, intent: "publish" }), /To publish/);
  assert.equal(await db.niceJobsTemplate.count({ where: { id: postingKey } }), 0);
  const savedPosting = await jobs.savePosting(editorId, posting);
  await assert.rejects(jobs.savePosting(editorId, posting), /already saved/);
  assert.deepEqual(await postedIds(), []);
  const editedPosting = { ...posting, id: savedPosting.id, description: "Support prospective applicants.", revision: (await jobs.detail(editorId, savedPosting.id)).version.revision };
  await jobs.savePosting(editorId, editedPosting);
  await assert.rejects(jobs.savePosting(editorId, { ...editedPosting, intent: "publish" }), /changed/);
  assert.deepEqual(await postedIds(), []);
  const live = await jobs.savePosting(editorId, { ...editedPosting, revision: editedPosting.revision + 1, intent: "publish" });
  assert.deepEqual(await postedIds(), [live.id]);
  assert.ok((await applications.create(candidate.id, { versionId: live.id, divisionId })).reference);
  assert.equal(await db.auditEvent.count({ where: { entityId: live.id, action: { in: ["nicejobs.job.approved", "nicejobs.job.pending_verification"] } } }), 0);
  const scopedRole = await db.role.create({ data: { organizationId: divisionId, name: "Posting author", key: "posting-author-test",
    permissions: { create: permissions(["nicejobs.job.create", "nicejobs.job.edit", "nicejobs.job.read"]) } } });
  const author = await db.user.create({ data: { email: "draft-author@example.invalid", person: { create: { displayName: "Draft author",
    memberships: { create: { organizationId: divisionId, roles: { create: { roleId: scopedRole.id } } } } } } } });
  const privatePosting = await jobs.savePosting(author.id, { ...posting, postingKey: randomUUID() });
  const authorDraft = (await jobs.detail(author.id, privatePosting.id)).version;
  await assert.rejects(jobs.savePosting(author.id, { ...editedPosting, id: privatePosting.id, revision: authorDraft.revision, intent: "publish" }));
  assert.equal((await jobs.detail(author.id, privatePosting.id)).version.status, "DRAFT");
  const direct = await jobs.savePosting(editorId, { ...posting, postingKey: randomUUID(), engagement: "INTERNSHIP", description: "A second public opening", intent: "publish" });
  const internship = (await jobs.detail(editorId, direct.id)).version;
  assert.equal(internship.status, "PUBLISHED");
  assert.deepEqual((await applications.publicOpportunities({ kind: "all", code: internship.template.code })).records.map(row => row.id), [direct.id]);

  const scopedRoleSetup = (await jobs.launchSetup(author.id)).find(role => role.code === "JOB-DCM")!;
  assert.deepEqual(scopedRoleSetup.draftAreas.map(area => area.id), [divisionId]);
  await assert.rejects(jobs.createLaunchDraft(candidate.id, "JOB-DCM", [divisionId]));
  await assert.rejects(jobs.createLaunchDraft(author.id, "JOB-001", [divisionId]));
  const launch = await jobs.createLaunchDraft(author.id, "JOB-DCM", [divisionId]);
  assert.equal((await jobs.createLaunchDraft(author.id, "JOB-DCM", [divisionId])).id, launch.id);
  await jobs.editListing(author.id, launch.id, launch.revision, {title:"Updated launch role", description:"Updated listing details"});
  await assert.rejects(jobs.editListing(author.id, launch.id, launch.revision, {title:"Stale title"}));
  assert.equal((await jobs.detail(author.id,launch.id)).version.configuration, launch.configuration);
  const working = await jobs.newVersion(author.id, live.id, (await jobs.detail(author.id,live.id)).version.template.revision, true);
  assert.equal((await jobs.newVersion(author.id, live.id, (await jobs.detail(author.id,live.id)).version.template.revision,true)).id, working.id);
  assert.deepEqual(await postedIds(), [live.id]);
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
