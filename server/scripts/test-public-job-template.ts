import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createContentFiles } from "../services/nicejobs/content-files";
import { openTestBucket } from "./test-r2-bucket";
import type { PrismaClient } from "@prisma/client";
import { createApplicationService } from "../services/nicejobs/applications";
import { createAdvisorTraining } from "../services/nicejobs/advisor-training";
import { createNiceJobsService } from "../services/nicejobs/service";
import { createNiceJobsControlPanel } from "../services/nicejobs/control-panel";
import { createFutureChapters } from "../services/nicejobs/future-chapters";
import { defaultLevelJobs, readJourneyPublication } from "../services/nicejobs/journey-publication";
import { missionJobOpenings } from "../services/nicejobs/participant-journey-read";

export async function checkPublicJobTemplate(db: PrismaClient, editorId: string, managerId: string, roleId: string, companyId: string, divisionId: string) {
  const jobs = createNiceJobsService(db);
  const applications = createApplicationService(db);
  const placement = async () => {
    const settings = await db.niceJobsPortalSetting.findFirst({where:{id:"nice-jobs", companyId}});
    return readJourneyPublication(settings?.futureChapters).levelJobs ?? defaultLevelJobs;
  };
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
    terms: { companyName: "Campus careers", roles: [{ id: randomUUID(), title: "Coordinator", incentive: "500 per admission", slots: 3 }],
      workArrangement: "REMOTE", location: "India", eligibility: "Experience supporting applicants", compensation: "INR 30,000 per month", incentives: "" } };
  const postedCode = "POST-" + postingKey.replaceAll("-", "").slice(0, 16).toUpperCase();
  const postedIds = async () => (await applications.publicOpportunities({ kind: "jobs", code: postedCode })).records.map(row => row.id);
  await assert.rejects(jobs.savePosting(candidate.id, posting));
  await assert.rejects(jobs.savePosting(editorId, { ...posting, intent: "publish" }), /To publish/);
  assert.equal(await db.niceJobsTemplate.count({ where: { id: postingKey } }), 0);
  const savedPosting = await jobs.savePosting(editorId, { ...posting, terms: { ...posting.terms,
    roles: [{ ...posting.terms.roles[0], completionIncentiveINR: "24" }] } });
  await assert.rejects(jobs.savePosting(editorId, posting), /already saved/);
  assert.deepEqual(await postedIds(), []);
  const editedPosting = { ...posting, id: savedPosting.id, description: "Support prospective applicants.", revision: (await jobs.detail(editorId, savedPosting.id)).version.revision };
  await jobs.savePosting(editorId, editedPosting);
  await assert.rejects(jobs.savePosting(editorId, { ...editedPosting, intent: "publish" }), /changed/);
  assert.deepEqual(await postedIds(), []);
  const live = await jobs.savePosting(editorId, { ...editedPosting, revision: editedPosting.revision + 1, intent: "publish" });
  const publishedVersion = (await jobs.detail(editorId, live.id)).version;
  assert.equal(JSON.parse(publishedVersion.configuration!).posting.roles[0].completionIncentiveINR, "24");
  assert.deepEqual(await postedIds(), [live.id]);
  const singleRoleDraft = await applications.create(candidate.id, { versionId: live.id, divisionId, postingRoleId: posting.terms.roles[0].id });
  assert.deepEqual(await applications.applicationForPosting(candidate.id, live.id), { reference: singleRoleDraft.reference });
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

  assert.deepEqual((await applications.opportunities(candidate.id, { versionId: internship.id })).records.map(row => row.id), [internship.id]);

  const secondCandidate = await db.user.create({ data: { email: "other-posting@example.invalid", person: { create: {
    displayName: "Second applicant", metadata: JSON.stringify({ niceJobsApplicant: { age: 25, education: "Graduate", location: "Pune", minutes: 60, experience: "", consent: "accepted" } }),
    memberships: { create: { organizationId: divisionId, roles: { create: { roleId: candidateRole.id } } } },
  } } } });
  const { storage, close } = await openTestBucket();
  const files = createContentFiles(db, storage);
  const uploadedFiles: string[] = [];
  try {
    const advisorId = randomUUID(), tutorId = randomUUID();
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
    const upload = { organizationId: divisionId, postingRoleId: advisorId, idempotencyKey: randomUUID(), filename: "guide.pdf", mime: "application/pdf" };
    await assert.rejects(files.upload(candidate.id, upload, pdf));
    const file = await files.upload(editorId, upload, pdf);
    uploadedFiles.push(file.id);
    const guide = { kind: "file", id: randomUUID(), fileId: file.id, title: "Advisor brochure", category: "Marketing material" };
    const wav = Buffer.from("524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000", "hex");
    const audio = await files.upload(editorId, { ...upload, idempotencyKey: randomUUID(), filename: "introduction.wav", mime: "audio/wav" }, wav);
    uploadedFiles.push(audio.id);
    const recording = { kind: "file", id: randomUUID(), fileId: audio.id, title: "Advisor introduction", category: "Resource" };
    const tutorLink = { kind: "link", id: randomUUID(), title: "Tutor handbook", category: "Training material", url: "https://example.org/tutors" };
    const library = await db.niceJobsKnowledge.create({ data: { companyId, kind: "RESOURCE", createdByUserId: editorId } });
    const source = await db.niceJobsKnowledgeVersion.create({ data: {
      contentId: library.id, number: 1, status: "PUBLISHED", current: true, publishedAt: new Date(), organizationId: divisionId,
      audience: "DIVISION", visibility: "WORKER", ownerUserId: editorId, title: "Learner introduction", summary: "Opening a call",
      purpose: "", body: "Ask about the learner's goals.", resourceType: "REFERENCE",
    } });
    const training = { kind: "library", category: "Training material", id: randomUUID(), title: source.title, contentId: library.id };
    assert.ok((await jobs.postingLibrary(editorId)).some(item => item.contentId === library.id));
    const roles = [
      { id: advisorId, title: "Advisor", journeyLevel: 4, incentive: "500 per admission", slots: 1, resources: [guide, training, recording],
        bonus: { amountINR: "250", condition: "Complete five admissions" } },
      { id: tutorId, title: "Tutor", incentive: "250 per session", slots: 1, minimumCompletedLevels: 1, resources: [tutorLink] },
    ];
    const companyPosting = { ...posting, postingKey: randomUUID(), title: "Campus hiring", description: "Education services",
      terms: { ...posting.terms, companyName: "Campus team", programmeDuration: { amount: 6, unit: "weeks" }, roles } };
    await assert.rejects(jobs.savePosting(editorId, { ...companyPosting, terms: { ...companyPosting.terms,
      roles: [{ ...roles[1], resources: [guide] }] } }), /Upload each file/);
    const companyDraft = await jobs.savePosting(editorId, companyPosting);
    const savedCompanyDraft = await jobs.detail(editorId, companyDraft.id);
    assert.deepEqual(JSON.parse(savedCompanyDraft.version.configuration!).posting.roles, roles);
    assert.equal((await placement())[3], null, "Drafts do not reserve levels");
    const opening = await jobs.savePosting(editorId, { ...companyPosting, id: companyDraft.id, revision: savedCompanyDraft.version.revision, intent: "publish" });
    const available = async () => (await applications.opportunities(candidate.id, { versionId: opening.id })).records[0];
    const advisorKey = savedCompanyDraft.version.template.code + "/" + advisorId;
    const tutorKey = savedCompanyDraft.version.template.code + "/" + tutorId;
    assert.equal((await placement())[3], advisorKey);
    assert.deepEqual(missionJobOpenings([await available()], await placement()).map(row => row.title), ["Tutor"]);
    assert.ok(!JSON.parse((await jobs.detail(editorId, opening.id)).version.configuration!).posting.roles.some((role: {journeyLevel?: number}) => role.journeyLevel !== undefined));
    const conflictingKey = randomUUID();
    await assert.rejects(jobs.savePosting(editorId, { ...posting, intent:"publish", description:"Another opening", postingKey:conflictingKey,
      terms:{...posting.terms, roles:[{...posting.terms.roles[0], journeyLevel:4}]} }), /already has a job/);
    assert.equal(await db.niceJobsTemplate.count({where:{id:conflictingKey}}), 0);
    assert.equal((await placement())[3], advisorKey);
    const editor = createFutureChapters(db);
    const publication = await editor.read(editorId, true);
    const otherKey = postedCode + "/" + posting.terms.roles[0].id;
    const moved = [...(await placement())];
    moved[3] = otherKey;
    moved[4] = advisorKey;
    await editor.publish(editorId, {expected:publication.expected, chapters:publication.chapters, levelJobs:moved});
    assert.deepEqual(await placement(), moved);
    await assert.rejects(editor.publish(editorId, {expected:publication.expected, chapters:publication.chapters, levelJobs:defaultLevelJobs}), /Reload/);
    assert.equal((await available()).disclosure?.posting?.companyName, "Campus team");
    assert.equal((await jobs.postingFile(editorId, opening.id, advisorId, guide.id)).id, file.id);
    const publicRecord = (await applications.publicOpportunities({ kind: "all", code: savedCompanyDraft.version.template.code })).records[0];
    for (const record of [publicRecord, await available()]) {
      assert.ok(record);
      assert.deepEqual(record.disclosure?.posting?.programmeDuration, companyPosting.terms.programmeDuration);
      assert.deepEqual(record.roles?.find(role => role.id === advisorId)?.bonus, roles[0].bonus);
      assert.equal(record.roles?.find(role => role.id === tutorId)?.bonus, undefined);
      assert.ok(!JSON.stringify(record).includes(tutorLink.url) && !JSON.stringify(record).includes(file.id));
    }
    const apply = (userId: string, roleId: string) => applications.create(userId, { versionId: opening.id, divisionId, postingRoleId: roleId });
    const submit = (userId: string, application: {reference: string; revision: number}) =>
      applications.mutate(userId, { reference: application.reference, revision: application.revision, action: "SUBMIT", acceptApplicationTerms: true });
    const applicants = [candidate.id, secondCandidate.id];
    assert.equal(publicRecord.roles?.find(role => role.id === tutorId)?.minimumCompletedLevels, 1);
    assert.equal((await available()).roles?.find(role => role.id === tutorId)?.completedLevels, 0);
    await assert.rejects(apply(candidate.id, tutorId), /Requires 1 completed level/);
    const drafts = await Promise.all(applicants.map(id => apply(id, roles[0].id)));
    for (const [index, id] of applicants.entries()) {
      assert.deepEqual(await applications.applicationForPosting(id, opening.id, roles[0].id), { reference: drafts[index].reference });
      assert.equal(await applications.applicationForPosting(id, opening.id, tutorId), null);
      assert.equal(await applications.applicationForPosting(id, opening.id), null);
    }
    assert.deepEqual((await available()).roles?.map(role => role.remaining), [1, 1]);
    const submissions = await Promise.allSettled(applicants.map((id, index) => submit(id, drafts[index])));
    assert.equal(submissions.filter(result => result.status === "fulfilled").length, 1);
    const loser = submissions.findIndex(result => result.status === "rejected" && /slots.*filled/.test(result.reason.message));
    assert.notEqual(loser, -1);
    await assert.rejects(apply(applicants[loser], roles[0].id), /slots.*filled/);
    assert.equal((await applications.detail(applicants[loser], drafts[loser].reference, true)).canEdit, false);
    assert.deepEqual((await available()).roles?.map(role => role.remaining), [0, 1]);
    const participant = await db.person.findFirstOrThrow({ where: { users: { some: { id: applicants[loser] } } } });
    const completedSetup = JSON.stringify({ ...JSON.parse(participant.metadata!), niceJobsMonthlyEarningTarget: 5000,
      niceJobsEarningPreferences: { reason: "Study", minutes: 60 },
      niceJobsOnboarding: { opportunityEcosystemCompletedAt: new Date().toISOString(), initialEarningPlanCompletedAt: new Date().toISOString() } });
    await db.person.update({ where: { id: participant.id }, data: { metadata: completedSetup } });
    const eligible = (await applications.opportunities(applicants[loser], { versionId: opening.id })).records[0];
    assert.equal(eligible.roles?.find(role => role.id === tutorId)?.completedLevels, 1);
    await assert.rejects(apply(applicants[1 - loser], tutorId), /Requires 1 completed level/);
    const otherRole = await apply(applicants[loser], roles[1].id);
    await db.person.update({ where: { id: participant.id }, data: { metadata: participant.metadata } });
    assert.equal((await applications.detail(applicants[loser], otherRole.reference, true)).canEdit, false);
    await assert.rejects(submit(applicants[loser], otherRole), /Requires 1 completed level/);
    await db.person.update({ where: { id: participant.id }, data: { metadata: completedSetup } });
    const filled = await submit(applicants[loser], otherRole);
    assert.equal(await available(), undefined);
    assert.deepEqual(await applications.applicationForPosting(applicants[loser], opening.id, tutorId), { reference: filled.reference });
    await applications.mutate(applicants[loser], { reference: filled.reference, revision: filled.revision, action: "WITHDRAW" });
    assert.equal(await applications.applicationForPosting(applicants[loser], opening.id, tutorId), null);
    assert.deepEqual((await available()).roles?.map(role => role.remaining), [0, 1]);
    const winner = 1 - loser, acceptedRef = drafts[winner].reference;
    const trainerRole = await db.role.create({ data: { name: "Training editor", key: "posting-training-editor", organizationId: divisionId,
      permissions: { create: permissions(["organization.read", "nicejobs.orientation.manage", "nicejobs.onboarding.read", "nicejobs.knowledge.read", "nicejobs.knowledge.manage"]) } } });
    const trainer = await db.user.create({ data: { email: "posting-trainer@example.invalid", person: { create: { displayName: "Training editor",
      memberships: { create: { organizationId: divisionId, roles: { create: { roleId: trainerRole.id } } } } } } } });
    const lessons = createAdvisorTraining(db, files);
    const choices = (await lessons.management(trainer.id, divisionId, undefined, true)).jobs;
    assert.ok(choices.some(job => job.key === advisorKey && job.title === "Advisor"));
    assert.ok(choices.some(job => job.key === tutorKey && job.title === "Tutor"));
    const reading = { id: randomUUID(), divisionId, jobKey: advisorKey, title: "Admissions briefing",
      resources: [{ kind: "text", title: "First conversation", value: "Ask about the learner’s goals." }] };
    await assert.rejects(lessons.publish(trainer.id, { ...reading, jobKey: "unknown" }), /Choose a published job/);
    await lessons.publish(trainer.id, reading);
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), jobKey: tutorKey, title: "Tutor briefing" });
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), jobKey: null, title: "Area welcome" });
    const titles = async (id: string) => (await lessons.assigned(id)).lessons.map(row => [row.title, row.jobTitle]);
    assert.deepEqual(await titles(applicants[winner]), [["Area welcome", null]]);
    assert.deepEqual(await applications.jobResources(applicants[winner], acceptedRef), []);
    await assert.rejects(applications.jobResourceFile(applicants[winner], acceptedRef, guide.id));
    const accepted = await db.niceJobsApplication.update({ where: { reference: acceptedRef }, data: { status: "OFFER_ACCEPTED" } });
    await db.niceJobsOffer.create({ data: { applicationId: accepted.id, activeKey: accepted.id, number: 1, status: "ACCEPTED", acceptedAt: new Date(), createdByUserId: editorId, snapshot: "{}" } });
    assert.deepEqual(await titles(applicants[winner]), [["Area welcome", null], ["Admissions briefing", "Advisor"]]);
    assert.deepEqual(await titles(applicants[loser]), [["Area welcome", null]]);
    await assert.rejects(lessons.submit(applicants[winner], { lessonId: reading.id, attempt: 1, response: "Read" }), /unavailable/);
    const journeyFile = await files.upload(trainer.id, { organizationId: divisionId, idempotencyKey: randomUUID(), filename: "welcome.wav", mime: "audio/wav" }, wav);
    uploadedFiles.push(journeyFile.id);
    const firstLevelLesson = { ...reading, id: randomUUID(), journeyLevel: 1, newLevelTitle: "Induction",
      resources: [{ kind: "file", title: "Audio welcome", value: journeyFile.id }] };
    await lessons.publish(trainer.id, firstLevelLesson);
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 1 });
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 2, newLevelTitle: "Outreach" });
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), jobKey: tutorKey, journeyLevel: 1, newLevelTitle: "Teaching" });
    await assert.rejects(lessons.publish(trainer.id, { ...firstLevelLesson, id: randomUUID(), newLevelTitle: "Changed title" }), /levels changed/);
    await assert.rejects(lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 3 }), /levels changed/);
    await assert.rejects(lessons.publish(trainer.id, { ...firstLevelLesson, id: randomUUID(), jobKey: null }), /Select a job/);
    assert.deepEqual((await lessons.journeys(applicants[winner], acceptedRef))[0]?.levels, [
      { position: 1, title: "Induction", lessons: 2 }, { position: 2, title: "Outreach", lessons: 1 },
    ]);
    assert.deepEqual(await lessons.journeys(applicants[loser], acceptedRef), []);
    const level = { reference: acceptedRef, position: 1 };
    const visibleLessons = (await lessons.assigned(applicants[winner], undefined, level)).lessons;
    assert.equal(visibleLessons.length, 2);
    assert.ok(visibleLessons.every(lesson => lesson.jobKey === advisorKey && lesson.journeyLevel === 1));
    assert.equal((await lessons.attachment(applicants[winner], firstLevelLesson.id, journeyFile.id, false)).mediaType, "AUDIO");
    await assert.rejects(lessons.assigned(applicants[loser], undefined, level));
    await assert.rejects(lessons.attachment(applicants[loser], firstLevelLesson.id, journeyFile.id, false));
    const materials = (await applications.jobResources(applicants[winner])).flatMap(group => group.resources);
    assert.deepEqual(materials.map(item => item.title), [guide.title, source.title, recording.title]);
    assert.deepEqual(materials.filter(item => item.kind === "file").map(item => [item.mediaType, item.category]), [["PDF", "Marketing material"], ["AUDIO", "Resource"]]);
    const playable = await applications.jobResourceFile(applicants[winner], acceptedRef, recording.id);
    assert.deepEqual(Buffer.from(await (await storage.serve(playable, new Headers(), null)).arrayBuffer()), wav);
    await assert.rejects(applications.jobResourceFile(applicants[loser], acceptedRef, recording.id));
    assert.equal((await applications.jobTrainingMaterial(applicants[winner], acceptedRef, training.id)).body, source.body);
    assert.equal((await applications.jobTrainingMaterial(applicants[winner], acceptedRef, training.id)).jobTitle, "Advisor");
    await assert.rejects(applications.jobTrainingMaterial(applicants[loser], acceptedRef, training.id));
    await db.niceJobsKnowledgeVersion.update({ where: { id: source.id }, data: { current: false, status: "ARCHIVED" } });
    await assert.rejects(applications.jobTrainingMaterial(applicants[winner], acceptedRef, training.id));
    assert.ok(!(await jobs.postingLibrary(editorId)).some(item => item.contentId === library.id));
    await assert.rejects(jobs.savePosting(editorId, { ...companyPosting, postingKey: randomUUID() }), /published library resource/);
    const latest = await db.niceJobsKnowledgeVersion.create({ data: {
      contentId: library.id, number: 2, status: "PUBLISHED", current: true, publishedAt: new Date(), organizationId: divisionId,
      audience: "DIVISION", visibility: "WORKER", ownerUserId: editorId, title: "Updated introduction", summary: "", purpose: "",
      body: "Use the revised introduction.", resourceType: "REFERENCE",
    } });
    assert.equal((await applications.jobTrainingMaterial(applicants[winner], acceptedRef, training.id)).title, latest.title);
    const allowedFile = await applications.jobResourceFile(applicants[winner], acceptedRef, guide.id);
    assert.deepEqual(Buffer.from(await (await storage.serve(allowedFile, new Headers(), null)).arrayBuffer()), pdf);
    await assert.rejects(applications.jobResourceFile(applicants[loser], acceptedRef, guide.id));
    await assert.rejects(applications.jobResourceFile(applicants[winner], acceptedRef, tutorLink.id));
    const publishedPosting = (await jobs.detail(editorId, opening.id)).version;
    const nextDraft = await jobs.newVersion(editorId, opening.id, publishedPosting.template.revision, true);
    const republished = await jobs.savePosting(editorId, { ...companyPosting, id: nextDraft.id, revision: nextDraft.revision,
      terms: { ...companyPosting.terms, roles: [{ ...roles[0], journeyLevel:undefined, title: "Senior advisor", slots: 2, resources: [
        { ...tutorLink, id: randomUUID(), title: "New advisor guide", url: "https://example.org/advisors" }, { ...training, category: "Marketing material" },
      ] }, roles[1]] }, intent: "publish" });
    assert.deepEqual(await placement(), moved, "Editing a job must preserve the latest published level order");
    const nextOpening = (await applications.opportunities(candidate.id, { versionId: republished.id })).records[0];
    assert.deepEqual(nextOpening.roles?.map(role => [role.title, role.remaining]), [["Senior advisor", 1], ["Tutor", 1]]);
    await assert.rejects(applications.create(applicants[winner], { versionId: republished.id, divisionId, postingRoleId: advisorId }), /already have a submitted application/);
    assert.deepEqual(await applications.applicationForPosting(applicants[winner], republished.id, advisorId), { reference: acceptedRef });
    assert.equal(await applications.applicationForPosting(applicants[loser], republished.id, advisorId), null);
    const updatedMaterials = (await applications.jobResources(applicants[winner], acceptedRef))[0];
    assert.equal(updatedMaterials.title, "Senior advisor");
    assert.deepEqual(updatedMaterials.resources.map(item => [item.title, item.category]), [["New advisor guide", "Training material"], [latest.title, "Marketing material"]]);
    await db.niceJobsTemplate.update({ where: { id: publishedPosting.templateId }, data: { status: "PAUSED" } });
    assert.ok((await lessons.management(trainer.id, divisionId, undefined, true)).jobs.some(job => job.key === advisorKey));
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 1 });
    await db.niceJobsTemplate.update({ where: { id: publishedPosting.templateId }, data: { status: "PUBLISHED" } });
    await assert.rejects(applications.jobResourceFile(applicants[winner], acceptedRef, guide.id));
  } finally {
    try { await Promise.all(uploadedFiles.map(id => storage.rollback(id))); } finally { await close(); }
  }

  const control = createNiceJobsControlPanel(db);
  const nav = await control.navigation(editorId, {companyId, divisionId});
  assert.equal(nav.canArrangeJourney, true);
  assert.equal(nav.canReadProgrammeVersions, false);
  assert.ok(nav.groups.some(group => group.entries.some(entry => entry.view === "programme-management")));
  const authorNav = await control.navigation(author.id, {companyId, divisionId});
  assert.ok(!authorNav.groups.some(group => group.entries.some(entry => entry.view === "programme-management")));
  const listingDraft = (await jobs.detail(author.id, privatePosting.id)).version;
  await jobs.editListing(author.id, listingDraft.id, listingDraft.revision, {title:"Updated listing", description:"Updated listing details"});
  await assert.rejects(jobs.editListing(author.id, listingDraft.id, listingDraft.revision, {title:"Stale title"}));
  assert.equal((await jobs.detail(author.id,listingDraft.id)).version.configuration, listingDraft.configuration);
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
  await jobs.changeJob(editorId, { id:draft.id, revision:ready.revision + 2, to:"PUBLISHED", reason:"Publish as a Journey job",
    expectedJourney:await placement(), placementLevels:[1] }, true);
  assert.equal((await placement())[0], code);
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
  await jobs.changeJob(editorId, { id:newer.id, revision:newer.revision + 1, to:"PUBLISHED", reason:"Move the job to Missions",
    expectedJourney:await placement(), placementLevels:[0] }, true);
  assert.equal((await placement())[0], null);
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
  console.log("Verified public job publication, Journey and Missions placement, level changes and applications.");
}
