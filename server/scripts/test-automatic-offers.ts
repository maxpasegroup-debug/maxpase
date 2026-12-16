import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createTrackerParticipants } from "../services/nicejobs/tracker-participants";
import { createApplicationService } from "../services/nicejobs/applications";
import { matchJobOffer, processMatchingOffers } from "../services/nicejobs/automatic-offers";
import { createNiceJobsService } from "../services/nicejobs/service";
import { createRecruitmentService } from "../services/nicejobs/recruitment";
import { applicantRoleKey, applicantPermissionKeys } from "../services/nicejobs/applicant-access";

export async function checkAutomaticOffers(db: PrismaClient, publisher: string, directorRole: string, divisionId: string) {
  const applications = createApplicationService(db), recruitment = createRecruitmentService(db);
  const jobKeys = ["nicejobs.job.create", "nicejobs.job.edit", "nicejobs.job.publish", "nicejobs.offer.issue", "person.read", "program.read"];
  for (const key of jobKeys) await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: directorRole,
    permissionId: (await db.permission.findUniqueOrThrow({ where: { key } })).id } }, update: {},
    create: { role: { connect: { id: directorRole } }, permission: { connect: { key } } } });
  const role = await db.role.upsert({ where: { organizationId_key: { organizationId: divisionId, key: applicantRoleKey } },
    update: {}, create: { organizationId: divisionId, key: applicantRoleKey, name: "Applicant", permissions: {
      create: applicantPermissionKeys.map(key => ({ permission: { connect: { key } } })) } } });
  async function participant(name: string, minutes = 120) {
    return db.user.create({ data: { email: name + "@example.invalid", person: { create: { displayName: name,
      metadata: JSON.stringify({ niceJobsApplicant: { age: 24, education: "Diploma or ITI", location: "Test", minutes, experience: "", consent: "accepted" } }),
      memberships: { create: { organizationId: divisionId, roles: { create: { roleId: role.id } } } } } } } });
  }
  const first = await participant("first"), second = await participant("second"), unavailable = await participant("unavailable", 30);
  const company = await db.organization.findUniqueOrThrow({ where: { id: divisionId }, select: { parentId: true } });
  const makeProgramme = (slug: string) => db.program.create({ data: { name: slug, slug, organizationId: divisionId,
    companyOrganizationId: company.parentId!, status: "ACTIVE" } });
  const [design, media, advanced] = await Promise.all(["Design", "Media", "Advanced"].map(makeProgramme));
  const tracker = createTrackerParticipants(db);
  const postingRoleId = randomUUID();
  const post = { intent: "publish", postingKey: randomUUID(), revision: 0, divisionId, engagement: "INTERNSHIP",
    title: "Studio", description: "Work in the studio.", terms: { companyName: "Test studio", eligibility: "", incentives: "",
      location: "Remote", workArrangement: "REMOTE", compensation: "INR 500 per task", matching: { minimumDailyMinutes: 60, education: "Diploma or ITI" },
      programmeDuration: { amount: 1, unit: "months" },
      roles: [{ id: postingRoleId, title: "Studio assistant", incentive: "INR 500", slots: 1, programmeIds: [design.id, media.id],
        bonus: { amountINR: "125.50", condition: "Complete the studio induction" } },
        { id: randomUUID(), title: "Senior assistant", incentive: "INR 600", slots: 1, programmeIds: [advanced.id], minimumCompletedLevels: 1 }] } };
  const job = await createNiceJobsService(db).savePosting(publisher, post);
  const programmesFor = async (user: typeof first) => (await tracker.read(user.id)).programmes.map(programme => programme.id);
  // The same programme linked to a manually reviewed role does not unlock it by itself.
  await createNiceJobsService(db).savePosting(publisher, { ...post, postingKey: randomUUID(),
    terms: { ...post.terms, matching: undefined, eligibility: "Interview required",
      roles: [{ ...post.terms.roles[0], id: randomUUID(), programmeIds: [advanced.id] }] } });
  assert.deepEqual(await programmesFor(first), [design.id, media.id]);
  assert.deepEqual(await programmesFor(unavailable), []);
  const fields = { programmeId: design.id, name: "Sample Participant",
    phone: "+91 98765 43210", email: "Sample@Example.invalid", notes: "Call on Monday", status: "ENQUIRY" };
  const probe = { ...fields, intent: "create", requestId: randomUUID() };
  await assert.rejects(tracker.save(unavailable.id, probe), /available in your Admission Tracker/);
  const person = await db.person.findUniqueOrThrow({ where: { id: unavailable.personId! }, select: { metadata: true } });
  const metadata = JSON.parse(person.metadata!);
  const applicant = { ...metadata.niceJobsApplicant, minutes: 60 };
  const progressed = { niceJobsApplicant: applicant, niceJobsMonthlyEarningTarget: 1000,
    niceJobsEarningPreferences: { reason: "Study", minutes: 60 },
    niceJobsOnboarding: { opportunityEcosystemCompletedAt: new Date().toISOString(), initialEarningPlanCompletedAt: new Date().toISOString() } };
  await db.person.update({ where: { id: unavailable.personId! }, data: { metadata: JSON.stringify(progressed) } });
  assert.deepEqual(await programmesFor(unavailable), [advanced.id, design.id, media.id]);
  const tracked = await tracker.save(unavailable.id, { ...probe, programmeId: advanced.id });
  await db.person.update({ where: { id: unavailable.personId! }, data: { metadata: JSON.stringify({ ...progressed,
    niceJobsApplicant: { ...applicant, education: "Class 12" } }) } });
  assert.deepEqual(await programmesFor(unavailable), []);
  const changed = await tracker.read(unavailable.id, { editId: tracked });
  assert.equal(changed.editing?.id, tracked);
  await assert.rejects(tracker.save(unavailable.id, { ...fields, programmeId: advanced.id, intent: "update", revision: 0, id: tracked }), /available in your Admission Tracker/);
  await db.person.update({ where: { id: unavailable.personId! }, data: { metadata: person.metadata } });
  assert.equal(await db.niceJobsApplication.count({ where: { versionId: job.id } }), 0);
  assert.equal(await matchJobOffer(db, job.id, unavailable.id), 0);
  await assert.rejects(applications.create(unavailable.id, { versionId: job.id, divisionId, postingRoleId }), /qualifications/);
  const winners = await Promise.all([first, second].map(user => matchJobOffer(db, job.id, user.id)));
  assert.equal(winners[0] + winners[1], 1);
  const [winner, next] = winners[0] ? [first, second] : [second, first];
  const read = (user: typeof winner) => db.niceJobsApplication.findFirstOrThrow({ where: { versionId: job.id, creatorUserId: user.id }, include: { offers: true } });
  const app = await read(winner);
  assert.equal(app.submittedAt, null);
  assert.equal(app.status, "OFFER");
  assert.equal(app.offers.length, 1);
  const offeredTerms = JSON.parse(app.offers[0].snapshot);
  assert.equal(offeredTerms.programmeDuration, "1 month");
  assert.equal(offeredTerms.bonus, "₹125.50 · Complete the studio induction");
  assert.equal(await db.niceJobsAssignment.count({ where: { versionId: job.id } }), 0);
  assert.equal(await db.notification.count({ where: { resourceId: app.id, recipientUserId: winner.id } }), 1);
  await assert.rejects(applications.create(next.id, { versionId: job.id, postingRoleId, divisionId }), /filled/);
  assert.deepEqual(await programmesFor(winner), [design.id, media.id]);
  const decision = { reference: app.reference, revision: app.revision, offerReference: app.offers[0].reference, recordRevision: app.offers[0].revision };
  await assert.rejects(recruitment.mutate(next.id, { ...decision, operation: "ACCEPT_OFFER", acceptTerms: true }));
  await recruitment.mutate(winner.id, { ...decision, operation: "DECLINE_OFFER" });
  assert.deepEqual(await programmesFor(winner), []);
  await processMatchingOffers(db);
  const secondApp = await read(next);
  assert.equal(secondApp.offers.length, 1);
  assert.equal(await matchJobOffer(db, job.id, winner.id), 0);
  const accept = { operation: "ACCEPT_OFFER", reference: secondApp.reference, revision: secondApp.revision,
    offerReference: secondApp.offers[0].reference, recordRevision: secondApp.offers[0].revision, acceptTerms: true };
  await assert.rejects(recruitment.mutate(next.id, { ...accept, acceptTerms: undefined }), /accept/i);
  await recruitment.mutate(next.id, accept);
  await recruitment.mutate(next.id, accept);
  assert.equal((await read(next)).status, "OFFER_ACCEPTED");
  assert.equal(await db.niceJobsAssignment.count({ where: { versionId: job.id, status: "ACTIVE", profile: { personId: next.personId! } } }), 1);
  assert.deepEqual((await tracker.read(next.id)).programmes.map(p => p.id), [design.id, media.id]);
  const create = { ...fields, intent: "create", requestId: randomUUID() };
  await assert.rejects(tracker.save(next.id, { ...create, programmeId: advanced.id }), /available in your Admission Tracker/);
  await assert.rejects(tracker.save(next.id, { ...create, phone: "123" }), /phone/);
  const id = await tracker.save(next.id, create);
  assert.equal(await tracker.save(next.id, create), id);
  const initial = (await tracker.read(next.id, { programmeId: design.id, editId: id }));
  assert.equal(initial.rows.length, 1);
  assert.equal(initial.editing?.email, "sample@example.invalid");
  assert.equal(initial.editing?.phone, "+919876543210");
  const update = { ...fields, intent: "update", id, revision: 0, status: "CONTACTED", programmeId: media.id };
  assert.equal((await tracker.read(winner.id, { editId: id })).editing, null);
  await assert.rejects(tracker.save(winner.id, update), /unavailable/);
  await tracker.save(next.id, update);
  await assert.rejects(tracker.save(next.id, update), /updated elsewhere/);
  assert.deepEqual((await tracker.read(next.id, { programmeId: design.id })).rows, []);
  assert.equal((await tracker.read(next.id, { programmeId: media.id })).rows[0].status, "CONTACTED");
  // A placement can manage another contributor's entry in its programme. Matching alone only opens personal entries.
  const contributor = await participant("tracker-contributor");
  const sharedId = await tracker.save(contributor.id, { ...create, requestId: randomUUID() });
  assert.equal((await tracker.read(contributor.id, { editId: id })).editing, null);
  assert.equal((await tracker.read(next.id, { editId: sharedId })).editing?.ownerId, contributor.id);
  await tracker.save(next.id, { ...update, id: sharedId, programmeId: design.id });
  await assert.rejects(tracker.save(next.id, { ...update, id: sharedId, revision: 1 }), /must stay/);
  assert.equal((await tracker.read(next.id, { editId: tracked })).editing, null);
  await assert.rejects(tracker.save(next.id, { ...update, id: tracked }), /unavailable/);
  await db.person.update({ where: { id: contributor.personId! }, data: { metadata: null } });
  assert.deepEqual(await programmesFor(contributor), []);
  await db.program.update({ where: { id: media.id }, data: { status: "ARCHIVED" } });
  const archived = await tracker.read(next.id, { editId: id });
  assert.deepEqual(archived.programmes.map(p => p.id), [design.id]);
  assert.equal(archived.editing?.notes, "Call on Monday");
  await assert.rejects(tracker.save(next.id, { ...update, revision: 1, programmeId: design.id }), /available in your Admission Tracker/);
  const expiryJob = await createNiceJobsService(db).savePosting(publisher, { ...post, postingKey: randomUUID(),
    terms: { ...post.terms, roles: [{ ...post.terms.roles[0], id: randomUUID(), programmeIds: [design.id] }] } });
  assert.equal(await matchJobOffer(db, expiryJob.id, winner.id), 1);
  const invitation = await db.niceJobsOffer.findFirstOrThrow({ where: { application: { versionId: expiryJob.id, creatorUserId: winner.id } } });
  await db.niceJobsOffer.update({ where: { id: invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await processMatchingOffers(db);
  assert.equal((await db.niceJobsOffer.findUniqueOrThrow({ where: { id: invitation.id } })).status, "EXPIRED");
  assert.equal(await db.niceJobsAssignment.count({ where: { versionId: expiryJob.id } }), 0);
  const replacement = await participant("replacement");
  assert.equal(await matchJobOffer(db, expiryJob.id, replacement.id), 1);
  await db.niceJobsAssignment.updateMany({ where: { versionId: job.id, profile: { personId: next.personId! } }, data: { status: "ENDED" } });
  assert.deepEqual(await programmesFor(next), [design.id]);
  assert.equal((await tracker.read(next.id, { editId: sharedId })).editing, null);
  await assert.rejects(tracker.save(next.id, { ...update, id: sharedId, revision: 1, programmeId: design.id }), /unavailable/);
  await db.niceJobsTemplate.update({ where: { publishedVersionId: expiryJob.id }, data: { status: "ARCHIVED" } });
  assert.deepEqual(await programmesFor(next), []);
  await db.person.update({ where: { id: unavailable.personId! }, data: { metadata: null } });
  assert.deepEqual(await programmesFor(unavailable), []);
  await createNiceJobsService(db).savePosting(publisher, { ...post, postingKey: randomUUID(),
    terms: { ...post.terms, matching: { education: null, minimumDailyMinutes: 0 },
      roles: [{ ...post.terms.roles[0], id: randomUUID(), programmeIds: [design.id] }] } });
  assert.deepEqual(await programmesFor(unavailable), [design.id]);
  console.log("Automatic admission programme access, changing qualifications, Journey levels and read/write checks passed.");
  console.log("Job-scoped participant creation, updates, privacy, retries, archiving and assignment end passed.");
  console.log("Automatic matching, capacity, notification, decline, expiry, acceptance and replay passed.");
}
