import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createContentFiles } from "../services/nicejobs/content-files";
import { openTestBucket } from "./test-r2-bucket";
import type { PrismaClient } from "@prisma/client";
import { createApplicationService } from "../services/nicejobs/applications";
import { createLevelAdmissions } from "../services/nicejobs/level-admissions";
import { syncJobNotices } from "../services/nicejobs/level-notifications";
import { prepareNiceJobsAdmin } from "../services/nicejobs/provision-admin";
import { currentEarningsMonth } from "../services/nicejobs/overview-progress";
import { createLevelLeads } from "../services/nicejobs/level-leads";
import { practiceRevision } from "../services/nicejobs/advisor-practice";
import { createAdvisorTraining } from "../services/nicejobs/advisor-training";
import { createTrainingSessions } from "../services/nicejobs/training-sessions";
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
  const programmeMatching = { education: null, minimumDailyMinutes: 60 };
  const direct = await jobs.savePosting(editorId, { ...posting, terms: { ...posting.terms, programmeMatching }, postingKey: randomUUID(), engagement: "INTERNSHIP", description: "A second public opening", intent: "publish" });
  const internship = (await jobs.detail(editorId, direct.id)).version;
  assert.equal(internship.status, "PUBLISHED");
  const { automaticOfferPolicy, programmeAccessPolicy } = await import("../services/nicejobs/automatic-offer-policy");
  assert.deepEqual(programmeAccessPolicy(internship)?.criteria, programmeMatching);
  assert.equal(automaticOfferPolicy(internship), null);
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
      { id: advisorId, title: "Advisor", journeyLevel: 4, incentive: "500 per admission", admissionIncentiveINR: "500.25", slots: 1, resources: [guide, training, recording],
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
    const trainerRole = await db.role.create({ data: { name: "Training editor", key: "posting-training-editor", organizationId: divisionId,
      permissions: { create: permissions(["organization.read", "nicejobs.orientation.manage", "nicejobs.ojt.review", "nicejobs.onboarding.read", "nicejobs.knowledge.read", "nicejobs.knowledge.manage"]) } } });
    const trainer = await db.user.create({ data: { email: "posting-trainer@example.invalid", person: { create: { displayName: "Training editor",
      memberships: { create: { organizationId: divisionId, roles: { create: { roleId: trainerRole.id } } } } } } } });
    const trainerNav = await createNiceJobsControlPanel(db).navigation(trainer.id, { companyId, divisionId });
    assert.equal(trainerNav.trainingOnly, true);
    const trainerViews = trainerNav.groups.flatMap(group => group.entries.map(entry => entry.view));
    assert.ok(trainerViews.includes("templates"));
    for (const view of ["drafts", "published", "training-management", "onboarding", "content-management", "my-reviews"])
      assert.ok(!trainerViews.some(item => item === view));
    const lessons = createAdvisorTraining(db, files);
    assert.ok((await lessons.trainingPostings(trainer.id, divisionId)).some(job => job.key === advisorKey && job.canReview));
    assert.deepEqual(await lessons.trainingPostings(trainer.id, "another-area"), []);
    await assert.rejects(jobs.postingPreviews(trainer.id, opening.id, advisorKey));
    const previews = await jobs.postingPreviews(editorId, opening.id, advisorKey);
    assert.equal(previews.length, 1);
    assert.equal(previews[0].body, source.body);
    assert.deepEqual(await jobs.postingPreviews(editorId, opening.id, tutorKey), []);
    const sessions = createTrainingSessions(db);
    const jobPosting = { versionId: opening.id, jobKey: advisorKey, divisionIds: [divisionId] };
    const tutorPosting = { ...jobPosting, jobKey: tutorKey };
    const sessionInput = { divisionId, versionId: opening.id, jobKey: advisorKey, title: "Campus practice", startDate: "2030-01-15",
      startTime: "14:00", endDate: "2030-01-15", endTime: "15:00", timezone: "Asia/Kolkata" };
    const scheduled = await sessions.save(trainer.id, sessionInput);
    const tutorial = await sessions.save(trainer.id, { ...sessionInput, jobKey: tutorKey, title: "Tutor coaching" });
    const sessionIds = async (scope: typeof jobPosting) => (await sessions.management(trainer.id, divisionId, undefined, scope)).rows.map(row => row.id);
    assert.deepEqual(await sessionIds(jobPosting), [scheduled.id]);
    assert.deepEqual(await sessionIds(tutorPosting), [tutorial.id]);
    assert.equal(await sessions.detail(trainer.id, scheduled.id, tutorPosting), null);
    assert.equal(await sessions.detail(trainer.id, scheduled.id, { ...jobPosting, versionId: live.id }), null);
    await assert.rejects(sessions.save(trainer.id, { ...sessionInput, jobKey: advisorKey + "-unknown" }));
    await assert.rejects(sessions.save(trainer.id, { ...sessionInput, id: scheduled.id, versionId: live.id }));
    await assert.rejects(sessions.save(trainer.id, { ...sessionInput, id: scheduled.id, jobKey: tutorKey }), /no longer editable/);
    const cancelSession = { id: scheduled.id, revision: 0, versionId: opening.id, jobKey: advisorKey };
    await assert.rejects(sessions.cancel(trainer.id, { ...cancelSession, versionId: live.id }));
    await assert.rejects(sessions.cancel(trainer.id, { ...cancelSession, jobKey: tutorKey }), /no longer cancellable/);
    await sessions.save(trainer.id, { ...sessionInput, id: scheduled.id, revision: 0, title: "Advisor practice" });
    assert.equal((await sessions.detail(trainer.id, scheduled.id, jobPosting))?.title, "Advisor practice");
    const choices = (await lessons.management(trainer.id, divisionId, undefined, true)).jobs;
    assert.ok(choices.some(job => job.key === advisorKey && job.title === "Advisor"));
    assert.ok(choices.some(job => job.key === tutorKey && job.title === "Tutor"));
    const reading = { id: randomUUID(), divisionId, jobKey: advisorKey, title: "Admissions briefing",
      resources: [{ kind: "text", title: "First conversation", value: "Ask about the learner’s goals." }] };
    const journeyFile = await files.upload(trainer.id, { organizationId: divisionId, idempotencyKey: randomUUID(), filename: "welcome.wav", mime: "audio/wav" }, wav);
    uploadedFiles.push(journeyFile.id);
    const firstLevelLesson = { ...reading, title: "Welcome", instructions: "Describe the role.", id: randomUUID(), journeyLevel: 1, newLevelTitle: "Induction",
      resources: [{ kind: "file", title: "Audio welcome", value: journeyFile.id }] };
    await lessons.publish(trainer.id, firstLevelLesson);
    const study = (userId: string, jobKey: string) => lessons.assigned(userId, undefined, { jobKey });
    const lockedLesson = { ...firstLevelLesson, id: randomUUID(), jobKey: tutorKey, newLevelTitle: "Teaching" };
    await lessons.publish(trainer.id, lockedLesson);
    assert.deepEqual((await study(candidate.id, advisorKey)).lessons.map(row => row.id), [firstLevelLesson.id]);
    assert.deepEqual((await study(candidate.id, tutorKey)).lessons, []);
    assert.deepEqual((await study(candidate.id, savedCompanyDraft.version.template.code)).lessons, []);
    assert.equal((await lessons.attachment(candidate.id, firstLevelLesson.id, journeyFile.id, false)).mediaType, "AUDIO");
    await assert.rejects(lessons.attachment(candidate.id, lockedLesson.id, journeyFile.id, false));
    const [task] = (await study(candidate.id, advisorKey)).lessons[0].practiceTasks;
    const practice = { taskId: task.id, practiceRevision: practiceRevision(task.id, task.prompt), attempt: 1, response: "I help prospective students." };
    await assert.rejects(lessons.submit(candidate.id, { ...practice, lessonId: lockedLesson.id }), /unavailable/);
    await lessons.submit(candidate.id, { ...practice, lessonId: firstLevelLesson.id });
    assert.equal((await study(candidate.id, advisorKey)).lessons[0].attempts[0].status, "SUBMITTED");
    assert.equal((await study(secondCandidate.id, advisorKey)).lessons[0].attempts.length, 0);
    assert.deepEqual((await applications.jobResources(candidate.id, { jobKey: advisorKey }))[0].resources.map(row => row.id), [guide.id, training.id, recording.id]);
    assert.equal((await applications.jobTrainingMaterial(candidate.id, { jobKey: advisorKey }, training.id)).title, source.title);
    assert.equal((await applications.jobResourceFile(candidate.id, { jobKey: advisorKey }, guide.id)).mediaType, "PDF");
    assert.deepEqual(await applications.jobResources(candidate.id, { jobKey: tutorKey }), []);
    await assert.rejects(applications.jobResourceFile(candidate.id, { jobKey: tutorKey }, guide.id));
    const leads = createLevelLeads(db);
    const lead = { jobKey: advisorKey, name: "Example Student", phone: "98765 43210", notes: "Asked about fees", stage: "New", followUp: "2027-01-20" };
    await assert.rejects(leads.save(candidate.id, { ...lead, consent: false }));
    await assert.rejects(leads.save(candidate.id, { ...lead, jobKey: tutorKey, consent: true }), /Unlock/);
    await assert.rejects(leads.list(candidate.id, tutorKey), /Unlock/);
    await leads.save(candidate.id, { ...lead, consent: true });
    const [contact] = (await leads.list(candidate.id, advisorKey, "example")).rows;
    assert.equal(contact.phone, "+919876543210");
    assert.equal(contact.followUp?.toISOString().slice(0, 10), lead.followUp);
    assert.equal((await leads.list(secondCandidate.id, advisorKey)).count, 0);
    await assert.rejects(leads.save(candidate.id, { ...lead, phone: contact.phone, consent: true }), /already/);
    const edit = { ...lead, id: contact.id, revision: 0, stage: "Interested" };
    await assert.rejects(leads.save(secondCandidate.id, edit), /unavailable/);
    await leads.save(candidate.id, edit);
    await assert.rejects(leads.save(candidate.id, edit), /changed/);
    assert.equal((await leads.list(candidate.id, advisorKey, "98765")).rows[0].stage, "Interested");
    // Test a separate learner without an application, offer or assignment.
    const learner = await db.user.create({ data: { email: "timed-learner@example.invalid", person: { create: {
      displayName: "Timed learner", memberships: { create: { organizationId: divisionId,
        roles: { create: { roleId: candidateRole.id } } } } } } } });
    const original = await db.niceJobsPortalSetting.findUniqueOrThrow({ where: { id: "nice-jobs" } });
    const editLevels = await editor.read(editorId, true);
    const jobOrder = [advisorKey, tutorKey, ...editLevels.jobChoices!.map(job => job.key).filter(key => key !== advisorKey && key !== tutorKey)];
    await editor.publish(editorId, { expected: editLevels.expected, jobOrder, limits: jobOrder.map(key => key === advisorKey ? 2 : null) });
    const savedLevels = await editor.read(editorId, true);
    assert.deepEqual(savedLevels.levelJobs?.filter(key => key === advisorKey || key === tutorKey), [advisorKey, tutorKey]);
    assert.equal(savedLevels.lessonDays?.[advisorKey], 2);
    assert.equal(savedLevels.lessonDays?.[tutorKey], undefined);
    const briefing = { ...reading, id: randomUUID() };
    await lessons.publish(trainer.id, briefing);
    const current = () => study(learner.id, advisorKey);
    const cycle = { advisorId_jobKey: { advisorId: learner.id, jobKey: advisorKey } };
    const expire = async () => {
      await db.niceJobsLevelStudy.update({ where: cycle, data: { deadlineAt: new Date() } });
    };
    const upcomingIds = async (key: string) => (await sessions.upcoming(learner.id, 6, { key, versionId: opening.id })).map(row => row.id);
    assert.deepEqual(await upcomingIds(advisorKey), [scheduled.id]);
    await assert.rejects(upcomingIds(tutorKey), /Unlock/);
    const laterSession = await sessions.save(trainer.id, { ...sessionInput, title: "Advisor follow-up", startTime: "16:00", endTime: "17:00" });
    const later = await sessions.upcoming(learner.id, 6, { key: advisorKey, versionId: opening.id }, scheduled.id);
    assert.deepEqual(later.map(row => row.id), [laterSession.id]);
    assert.equal(await db.niceJobsLevelStudy.findUnique({ where: cycle }), null);
    await sessions.cancel(trainer.id, { ...cancelSession, id: laterSession.id });
    const before = await current();
    assert.ok(before.learning?.needsStart && !before.lessons.length);
    assert.deepEqual(before.outline?.map(row => row.title), [briefing.title, firstLevelLesson.title]);
    assert.ok(!JSON.stringify(before.outline).includes("Ask about the learner"));
    assert.equal((await study(learner.id, tutorKey)).outline, undefined);
    await assert.rejects(lessons.attachment(learner.id, firstLevelLesson.id, journeyFile.id, false));
    assert.equal((await leads.list(learner.id, advisorKey)).count, 0);
    assert.equal((await applications.jobResources(learner.id, { jobKey: advisorKey })).length, 1);
    assert.equal(await db.niceJobsLevelStudy.findUnique({ where: cycle }), null);
    await assert.rejects(lessons.recordLesson(learner.id, briefing.id, true, 0));
    await assert.rejects(lessons.openTimedLesson(learner.id, lockedLesson.id, 0));
    assert.equal(await db.niceJobsLevelStudy.findUnique({ where: cycle }), null);
    // Only the first lesson starts the clock. Concurrent opens share it.
    await assert.rejects(lessons.openTimedLesson(learner.id, firstLevelLesson.id, 0), /first lesson/);
    assert.equal(await db.niceJobsLevelStudy.findUnique({ where: cycle }), null);
    await Promise.all([0, 1].map(() => lessons.openTimedLesson(learner.id, briefing.id, 0)));
    const began = (await current()).learning!;
    assert.equal(began.deadline!.getTime() - began.startedAt!.getTime(), 2 * 86400000);
    // Changing the deadline in Job postings cannot shorten a running attempt.
    await editor.publish(editorId, { expected: savedLevels.expected, jobOrder, limits: jobOrder.map(key => key === advisorKey ? 1 : null) });
    assert.equal((await current()).learning?.deadline?.getTime(), began.deadline!.getTime());
    assert.equal(began.attempt, 1);
    assert.equal(began.next?.id, briefing.id);
    assert.deepEqual((await current()).lessons.map(row => row.id), [briefing.id]);
    assert.deepEqual((await lessons.assigned(learner.id, briefing.id, { jobKey: advisorKey })).lessons, []);
    await assert.rejects(lessons.recordLesson(learner.id, firstLevelLesson.id, false, 1), /previous lesson/);
    await assert.rejects(lessons.recordLesson(learner.id, firstLevelLesson.id, true, 1), /previous lesson/);
    await assert.rejects(lessons.submit(learner.id, { ...practice, lessonId: firstLevelLesson.id }), /previous lesson/);
    await assert.rejects(lessons.attachment(learner.id, firstLevelLesson.id, journeyFile.id, false), /previous lesson/);
    await lessons.recordLesson(learner.id, briefing.id, true, 1);
    assert.equal((await current()).learning?.next?.id, firstLevelLesson.id);
    assert.equal((await lessons.attachment(learner.id, firstLevelLesson.id, journeyFile.id, false)).mediaType, "AUDIO");
    await lessons.recordLesson(learner.id, firstLevelLesson.id, false, 1);
    assert.equal((await current()).learning?.deadline?.getTime(), began.deadline!.getTime());
    await assert.rejects(lessons.recordLesson(learner.id, firstLevelLesson.id, true, 1), /practice/);
    await lessons.submit(learner.id, { ...practice, lessonId: firstLevelLesson.id });
    const previous = (await current()).lessons.find(row => row.id === firstLevelLesson.id)!.attempts[0];
    await lessons.decide(trainer.id, { id: previous.id, status: "REVISION", feedback: "Revise the previous attempt" });
    await expire();
    assert.ok((await current()).learning?.expired, "An outstanding revision must reset the level");
    await assert.rejects(lessons.recordLesson(learner.id, briefing.id, true, 1));
    await assert.rejects(leads.list(learner.id, tutorKey), /Unlock/);
    assert.deepEqual((await current()).outline?.map(row => row.id), [briefing.id, firstLevelLesson.id]);
    await assert.rejects(lessons.openTimedLesson(learner.id, firstLevelLesson.id, 1), /first lesson/);
    await lessons.openTimedLesson(learner.id, briefing.id, 1);
    const restart = await current();
    assert.equal(restart.learning?.completed, 0);
    assert.equal(restart.learning!.deadline!.getTime() - restart.learning!.startedAt!.getTime(), 86400000);
    assert.deepEqual(restart.lessons.map(row => row.id), [briefing.id]);
    await assert.rejects(lessons.recordLesson(learner.id, briefing.id, true, 1));
    await lessons.recordLesson(learner.id, briefing.id, true, 2);
    assert.equal((await current()).learning?.percent, 50);
    assert.equal((await current()).lessons.find(row => row.id === firstLevelLesson.id)!.attempts[0].feedback, "Revise the previous attempt");
    await assert.rejects(lessons.submit(learner.id, { ...practice, lessonId: firstLevelLesson.id, attempt: 2 }));
    await lessons.submit(learner.id, { ...practice, lessonId: firstLevelLesson.id, attempt: 2,
      practiceRevision: practiceRevision(task.id, task.prompt, task.submissionTypes, 2) });
    await expire();
    const pending = await current();
    assert.ok(pending.learning?.pendingOnly && !pending.learning.expired);
    assert.deepEqual((await study(learner.id, tutorKey)).lessons, []);
    await assert.rejects(lessons.openTimedLesson(learner.id, briefing.id, 2));
    await lessons.decide(trainer.id, { id: pending.lessons.find(row => row.id === firstLevelLesson.id)!.attempts[0].id,
      status: "COMPLETE", feedback: "Good work" });
    assert.equal((await current()).learning?.percent, 100);
    const unlocked = (await applications.opportunities(learner.id, { versionId: opening.id })).records[0];
    assert.equal(unlocked.roles?.find(role => role.id === tutorId)?.completedLevels, 1);
    assert.deepEqual((await study(learner.id, tutorKey)).lessons.map(row => row.id), [lockedLesson.id]);
    assert.deepEqual(await upcomingIds(tutorKey), [tutorial.id]);
    assert.deepEqual(await upcomingIds(advisorKey), [scheduled.id]);
    await sessions.cancel(trainer.id, { ...cancelSession, revision: 1 });
    assert.deepEqual(await upcomingIds(advisorKey), []);
    assert.deepEqual(await upcomingIds(tutorKey), [tutorial.id]);
    assert.equal((await leads.list(learner.id, tutorKey)).count, 0);
    assert.equal((await applications.jobResources(learner.id, { jobKey: tutorKey }))[0].resources[0].id, tutorLink.id);
    assert.equal((await current()).learning?.attempt, 2);
    const reviewed = await lessons.management(trainer.id, divisionId, undefined, false, { status: "ALL", search: "Timed learner" });
    assert.deepEqual(reviewed.pending.map(row => row.status).sort(), ["COMPLETE", "REVISION"]);
    const history = await lessons.management(trainer.id, divisionId, undefined, false, { status: "ALL", history: previous.id });
    assert.deepEqual(history.pending.map(row => row.attempt), [2, 1]);
    assert.equal(history.reviewCounts.reduce((total, row) => total + row._count, 0), 2);
    assert.equal((await lessons.management(trainer.id, divisionId, undefined, false, { status: "REVISION", search: "Timed learner" })).pending.length, 1);
    await syncJobNotices(learner.id, [divisionId], db);
    const notificationCount = () => db.notification.count({ where: { recipientUserId: learner.id, type: "NICE_JOBS_LEVEL" } });
    const notices = await notificationCount();
    assert.ok(notices >= 3);
    await syncJobNotices(learner.id, [divisionId], db);
    assert.equal(await notificationCount(), notices);
    // Exercise editing and reordering separately from the elapsed-deadline fixture.
    await db.niceJobsLevelStudy.update({ where: cycle, data: { deadlineAt: new Date(Date.now() + 86400000) } });
    const draft = { ...reading, id: randomUUID(), title: "Training guide", publication: "DRAFT", materialIds: [training.id], resources: [] };
    await lessons.publish(trainer.id, draft);
    assert.equal((await current()).learning?.total, 2);
    await assert.rejects(applications.jobTrainingMaterial(learner.id, { jobKey: advisorKey }, training.id));
    await assert.rejects(lessons.organize(learner.id, { id: draft.id, revision: 0, action: "PUBLISHED" }));
    await lessons.organize(trainer.id, { id: draft.id, revision: 0, action: "PUBLISHED" });
    const published = await current();
    assert.equal(published.learning?.total, 3);
    assert.equal((await applications.jobTrainingMaterial(learner.id, { jobKey: advisorKey }, training.id)).title, source.title);
    const editable = (await lessons.management(trainer.id)).lessons.find(row => row.id === draft.id)!;
    await lessons.updateContent(trainer.id, { ...draft, title: "Updated training guide", revision: editable.revision });
    await lessons.organize(trainer.id, { id: draft.id, revision: 1, action: "up" });
    assert.equal((await current()).outline?.[0].title, "Updated training guide");
    await assert.rejects(lessons.organize(trainer.id, { id: draft.id, revision: 1, action: "ARCHIVED" }));
    await lessons.organize(trainer.id, { id: draft.id, revision: 2, action: "ARCHIVED" });
    assert.equal((await current()).learning?.total, 2);
    await db.niceJobsAdvisorLesson.delete({ where: { id: draft.id } });
    await db.niceJobsAdvisorLesson.updateMany({ where: { jobKey: advisorKey }, data: { sortOrder: 0 } });
    const admissions = createLevelAdmissions(db);
    const advisorScope = { jobKey: advisorKey, divisionIds: [divisionId] };
    const tutorScope = { jobKey: tutorKey, divisionIds: [divisionId] };
    await assert.rejects(admissions.reviewQueue(learner.id, advisorScope));
    const tutorLessons = await lessons.management(trainer.id, divisionId, undefined, true, { status: "ALL" }, tutorScope);
    assert.deepEqual(tutorLessons.lessons.map(row => row.id), [lockedLesson.id]);
    assert.deepEqual(tutorLessons.jobs.map(row => row.key), [tutorKey]);
    assert.equal(tutorLessons.pending.length, 0);
    await assert.rejects(lessons.organize(trainer.id, { jobKey: tutorKey, id: firstLevelLesson.id, revision: 0, action: "ARCHIVED" }));
    assert.equal((await lessons.management(trainer.id, divisionId, undefined, false, {}, { ...advisorScope, divisionIds: [] })).lessons.length, 0);
    const operator = await prepareNiceJobsAdmin(db, { name: "Level owner", email: "level-owner@example.invalid", phone: "+12025550166" });
    const member = await db.niceJobsPlatformOwner.findUniqueOrThrow({ where: { userId: operator.userId } });
    await db.membership.update({ where: { id: member.membershipId }, data: { status: "ACTIVE" } });
    await db.user.update({ where: { id: operator.userId }, data: { status: "ACTIVE", emailVerifiedAt: new Date(),
      person: { update: { metadata: JSON.stringify({ authenticationRealm: "jobs", identitySource: "HR_APPOINTMENT",
        staffVerificationMethod: "EMAIL", staffOnboarding: "ACTIVE" }) } } } });
    const ownerNav = await createNiceJobsControlPanel(db).navigation(operator.userId, { companyId, divisionId });
    assert.ok(ownerNav.isNiceJobsOwner);
    const ownerViews = ownerNav.groups.flatMap(group => group.entries.map(entry => entry.view));
    assert.ok(ownerViews.includes("templates"));
    assert.ok(!ownerViews.includes("programme-admissions"));
    assert.equal(ownerNav.trainingOnly, false);
    for (const view of ["onboarding", "my-reviews", "training-management", "content-management"])
      assert.ok(!ownerViews.some(item => item === view));
    await admissions.configure(operator.userId, { jobKey: advisorKey, days: 30, admissions: 1, amount: "1500" });
    await leads.createLink(learner.id, advisorKey);
    const share = (await leads.link(learner.id, advisorKey))!;
    assert.equal((await leads.publicForm(share.token)).title, "Advisor");
    const enquiry = { name: "Test student", phone: "9876543211", consent: true };
    await assert.rejects(leads.enquire(share.token, { ...enquiry, consent: false }));
    await leads.enquire(share.token, enquiry);
    await leads.enquire(share.token, enquiry);
    const referral = await leads.list(learner.id, advisorKey);
    assert.equal(referral.total, 1);
    assert.equal(referral.rows[0].source, "REFERRAL");
    await leads.createLink(learner.id, advisorKey, true);
    await assert.rejects(leads.enquire(share.token, enquiry));
    const request = { id: referral.rows[0].id, jobKey: advisorKey, revision: 0 };
    assert.equal((await leads.list(learner.id, advisorKey, "", undefined, undefined, request.id)).rows[0].name, enquiry.name);
    assert.equal((await leads.list(learner.id, advisorKey, "", undefined, undefined, randomUUID())).count, 0);
    await assert.rejects(leads.requestAdmission(candidate.id, request));
    await leads.requestAdmission(learner.id, request);
    assert.equal((await leads.list(learner.id, advisorKey, "", undefined, "pending")).count, 1);
    const verify = { jobKey: advisorKey, id: request.id, revision: 1, action: "verify", note: "", reference: "PBA-001" };
    await assert.rejects(admissions.decide(learner.id, verify));
    assert.equal((await admissions.reviewQueue(operator.userId, advisorScope)).rows[0].id, request.id);
    assert.equal((await admissions.reviewQueue(operator.userId, tutorScope)).rows.length, 0);
    assert.equal((await admissions.milestones(operator.userId, advisorScope)).length, 1);
    assert.equal((await admissions.milestones(operator.userId, tutorScope)).length, 0);
    const counts = await lessons.jobSummary(operator.userId, jobPosting);
    assert.equal(counts.admissions, 1);
    assert.equal(counts.bonuses, 1);
    assert.equal(counts.lessons, 2);
    assert.equal(counts.sessions, 0);
    const tutorCounts = await lessons.jobSummary(operator.userId, tutorPosting);
    assert.equal(tutorCounts.admissions, 0);
    assert.equal(tutorCounts.sessions, 1);
    assert.equal((await lessons.jobSummary(trainer.id, jobPosting)).bonuses, null);
    await assert.rejects(admissions.decide(operator.userId, { ...verify, jobKey: tutorKey }));
    await admissions.decide(operator.userId, { ...verify, action: "return", note: "Correct the contact details" });
    assert.equal((await admissions.reviewQueue(operator.userId, advisorScope, undefined, "RETURNED", "98765 43211")).count, 1);
    assert.equal((await leads.list(learner.id, advisorKey, "", undefined, "corrections")).count, 1);
    await leads.requestAdmission(learner.id, { ...request, revision: 2 });
    await admissions.decide(operator.userId, { ...verify, revision: 3 });
    assert.equal((await admissions.reviewQueue(operator.userId, advisorScope, undefined, "VERIFIED", "pba-001")).count, 1);
    assert.equal((await admissions.reviewQueue(operator.userId, advisorScope, undefined, "VERIFIED", "pba-001")).verifiedAmount, 50025n);
    assert.equal((await admissions.reviewQueue(operator.userId, advisorScope, undefined, "VERIFIED", "unrelated")).verifiedAmount, 0n);
    const [awarded] = await admissions.milestones(operator.userId, advisorScope);
    assert.equal(awarded.awardsCount, 1);
    assert.equal(awarded.awardedAmount, 150000n);
    assert.equal((await admissions.reviewQueue(operator.userId, tutorScope, undefined, "VERIFIED", "pba-001")).count, 0);
    assert.equal((await admissions.reviewQueue(operator.userId, advisorScope)).count, 0);
    await assert.rejects(admissions.decide(operator.userId, { ...verify, revision: 3 }));
    assert.equal((await leads.list(learner.id, advisorKey, "", undefined, "admissions")).conversion, 100);
    const earned = await admissions.earnings(learner.id, currentEarningsMonth("UTC"));
    assert.equal(earned.admissions, 1);
    assert.equal(earned.amount, 200025n);
    assert.equal(earned.jobs.find(job => job.jobKey === advisorKey)?.rate, 50025n);
    assert.deepEqual((await admissions.earnings(learner.id, "2001-01")).jobs, []);
    assert.equal(earned.jobs.find(job => job.jobKey === advisorKey)!.milestones[0].award.amountPaise, 150000n);
    assert.deepEqual(await admissions.totals(learner.id, currentEarningsMonth("UTC")), { admissions: 1, amount: 200025n });
    const { personId } = await db.niceJobsLevelLead.findUniqueOrThrow({ where: { id: request.id }, select: { personId: true } });
    await db.niceJobsLevelLead.createMany({ data: Array.from({ length: 201 }, (_, index) => ({
      companyId, personId, jobKey: advisorKey, name: "Due student " + index, notes: "", phone: "+919000000" + String(index).padStart(3, "0"),
      followUp: new Date("2001-01-01"),
    })) });
    assert.equal((await leads.list(learner.id, advisorKey, "", undefined, "due")).count, 201);
    await syncJobNotices(learner.id, [divisionId], db);
    await syncJobNotices(learner.id, [divisionId], db);
    assert.equal(await db.notification.count({ where: { recipientUserId: learner.id, type: "NICE_JOBS_LEVEL",
      reference: { startsWith: "job-update:" + advisorKey + ":followup:" } } }), 201);
    await db.niceJobsAdvisorPractice.createMany({ data: Array.from({ length: 21 }, (_, index) => ({
      lessonId: firstLevelLesson.id, advisorId: learner.id, taskId: randomUUID(), taskNumber: index + 1, attempt: 1,
      instructionsSnapshot: "Queue sample", allowedTypesSnapshot: ["text"], submittedTypes: ["text"], response: "Queue sample " + index,
    })) });
    const queue = await lessons.management(trainer.id, divisionId, undefined, false, { search: "Queue sample" }, advisorScope);
    assert.equal(queue.pending.length, 20);
    assert.equal((await lessons.management(trainer.id, divisionId, undefined, false, { search: "Queue sample" }, tutorScope)).pending.length, 0);
    await assert.rejects(lessons.decide(trainer.id, { id: queue.pending[0].id, jobKey: tutorKey, status: "COMPLETE", feedback: "Other role" }));
    assert.ok(queue.reviewNext);
    const remaining = await lessons.management(trainer.id, divisionId, undefined, false, { search: "Queue sample", after: queue.reviewNext }, advisorScope);
    assert.equal(remaining.pending.length, 1);
    assert.equal(remaining.reviewNext, undefined);
    assert.ok(!queue.pending.some(row => row.id === remaining.pending[0].id));
    console.log("Verified lesson management, linked resources, reviews, notifications, referrals, admissions and bonus earnings.");
    await db.niceJobsAdvisorLesson.delete({ where: { id: briefing.id } });
    await db.niceJobsPortalSetting.update({ where: { id: original.id }, data: { futureChapters: original.futureChapters } });
    console.log("Verified lesson deadlines, protected reviews, restarts and next-level access.");
    assert.equal(await applications.applicationForPosting(candidate.id, opening.id, advisorId), null);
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
    assert.deepEqual((await study(applicants[loser], tutorKey)).lessons.map(row => row.id), [lockedLesson.id]);
    assert.deepEqual((await study(applicants[loser], advisorKey)).lessons, []);
    assert.deepEqual((await study(applicants[1 - loser], advisorKey)).lessons.map(row => row.id), [firstLevelLesson.id]);
    await assert.rejects(leads.list(applicants[loser], advisorKey), /Unlock/);
    assert.equal((await leads.list(applicants[loser], tutorKey)).count, 0);
    await assert.rejects(leads.save(applicants[loser], { ...edit, revision: 1, jobKey: tutorKey }), /unavailable/);
    await assert.rejects(applications.jobResourceFile(applicants[loser], { jobKey: tutorKey }, guide.id));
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
    await assert.rejects(lessons.attachment(applicants[winner], firstLevelLesson.id, journeyFile.id, false), /previous lesson/);
    await lessons.recordLesson(applicants[winner], reading.id, true, 0);
    assert.deepEqual(await titles(applicants[winner]), [["Area welcome", null], ["Admissions briefing", "Advisor"], ["Welcome", "Advisor"]]);
    assert.deepEqual(await titles(applicants[loser]), [["Area welcome", null]]);
    await assert.rejects(lessons.submit(applicants[winner], { ...practice, lessonId: reading.id, response: "Read" }), /unavailable/);
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 1 });
    await lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 2, newLevelTitle: "Outreach" });
    await assert.rejects(lessons.publish(trainer.id, { ...firstLevelLesson, id: randomUUID(), newLevelTitle: "Changed title" }), /levels changed/);
    await assert.rejects(lessons.publish(trainer.id, { ...reading, id: randomUUID(), journeyLevel: 3 }), /levels changed/);
    await assert.rejects(lessons.publish(trainer.id, { ...firstLevelLesson, id: randomUUID(), jobKey: null }), /Select a job/);
    const jobLessons = (await lessons.assigned(applicants[winner], undefined, { reference: acceptedRef })).lessons;
    assert.ok(jobLessons.length > 0 && jobLessons.every(lesson => lesson.jobKey === advisorKey));
    assert.ok(jobLessons.some(lesson => lesson.journeyLevel === null) && jobLessons.some(lesson => lesson.journeyLevel !== null));
    await assert.rejects(lessons.assigned(applicants[loser], undefined, { reference: acceptedRef }));
    assert.deepEqual((await lessons.journeys(applicants[winner], acceptedRef))[0]?.levels, [
      { position: 1, title: "Induction", lessons: 2 }, { position: 2, title: "Outreach", lessons: 1 },
    ]);
    assert.deepEqual(await lessons.journeys(applicants[loser], acceptedRef), []);
    const level = { reference: acceptedRef, position: 1 };
    const visibleLessons = (await lessons.assigned(applicants[winner], undefined, level)).lessons;
    assert.deepEqual(visibleLessons.map(row => row.id), [firstLevelLesson.id]);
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
    assert.deepEqual((await study(applicants[loser], advisorKey)).lessons, []);
    assert.ok((await study(applicants[winner], advisorKey)).lessons.length);
    await assert.rejects(leads.list(applicants[loser], advisorKey), /Unlock/);
    assert.equal((await leads.list(applicants[winner], advisorKey)).count, applicants[winner] === candidate.id ? 1 : 0);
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
  assert.equal(nav.canReadJobLevels, true);
  assert.ok(!nav.groups.some(group => group.entries.some(entry => entry.view === "applications")));
  assert.ok(nav.groups.some(group => group.entries.some(entry => entry.view === "templates")));
  assert.ok(!nav.groups.some(group => group.entries.some(entry => entry.view === "programme-management")));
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
