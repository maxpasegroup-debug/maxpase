import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { prepareNiceJobsAdmin } from "../services/nicejobs/provision-admin";
import { readConfirmedAdmissionEarnings, readMonthlyEarnings, currentEarningsMonth } from "../services/nicejobs/overview-progress";
import { createFinanceService } from "../services/nicejobs/finance";
import { createOfferDelivery } from "../services/nicejobs/offer-delivery";
import { createOfferDocumentService } from "../services/nicejobs/offer-document";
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
      roles: [{ id: postingRoleId, title: "Studio assistant", incentive: "INR 500", admissionIncentiveINR: "500.25", slots: 1, programmeIds: [design.id, media.id],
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
  const emailKey = { offerId: app.offers[0].id, accepted: false };
  assert.ok(await db.niceJobsOfferEmail.findUnique({ where: { offerId_accepted: emailKey } }));
  assert.equal((await recruitment.detail(winner.id, app.reference, true)).offers[0].emailPending, true);
  const sent: Buffer[] = [];
  let printed = 0;
  let mailClock = new Date();
  const mail = createOfferDelivery(db, () => mailClock, { configured: () => true,
    print: async html => { assert.ok(html.includes("Studio assistant")); return Buffer.from("%PDF-fixture-" + ++printed); },
    send: async letter => {
      assert.equal(letter.recipient, winner.email);
      assert.equal(letter.reference, app.offers[0].reference);
      sent.push(letter.pdf);
      if (sent.length === 1) throw new Error("Transient mail provider failure");
      return "mail-fixture";
    } });
  await mail.drain();
  assert.equal(printed, 0);
  await db.user.update({ where: { id: winner.id }, data: { emailVerifiedAt: mailClock } });
  await mail.drain();
  assert.equal(sent.length, 1);
  mailClock = new Date(mailClock.getTime() + 3 * 60_000);
  await Promise.all([mail.drain(), mail.drain()]);
  await mail.drain();
  assert.equal(printed, 1);
  assert.deepEqual(sent, [Buffer.from("%PDF-fixture-1"), Buffer.from("%PDF-fixture-1")]);
  assert.equal(await db.niceJobsOfferEmail.count({ where: emailKey }), 0);
  assert.equal((await recruitment.detail(winner.id, app.reference, true)).offers[0].emailAccepted, true);
  await assert.rejects(createOfferDocumentService(db).download(next.id, app.offers[0].reference));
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
  // Confirm an enrolment as a different, authorized admin and read it through the participant's own wallet.
  const { userId: adminId } = await prepareNiceJobsAdmin(db, { name: "Wallet admin", email: "wallet-admin@example.invalid", phone: "+12025550166" });
  const admin = await db.user.update({ where: { id: adminId }, data: { status: "ACTIVE", emailVerifiedAt: new Date() }, include: { person: true } });
  await db.person.update({ where: { id: admin.personId! }, data: { metadata: JSON.stringify({ ...JSON.parse(admin.person!.metadata!), staffOnboarding: "ACTIVE" }) } });
  await db.membership.updateMany({ where: { personId: admin.personId!, scopeKey: "hr-nicejobs-director" }, data: { status: "ACTIVE" } });
  const enrolment = { ...create, requestId: randomUUID(), status: "ENROLLED" };
  const enrolledId = await tracker.save(next.id, enrolment);
  const review = await tracker.read(adminId, { editId: enrolledId });
  assert.equal(review.options.length, 1);
  assert.equal(review.options[0].amountINR, "500.25");
  const confirmation = { id: enrolledId, revision: 0, assignmentId: review.options[0].id, admissionReference: "REG-123", amountINR: "500.25" };
  assert.deepEqual(await readConfirmedAdmissionEarnings(next.id, db), { admissions: 0, amountMinor: 0n });
  await assert.rejects(tracker.confirm(next.id, confirmation), /Administrator/);
  await assert.rejects(tracker.confirm(adminId, { ...confirmation, amountINR: "900" }), /rate/);
  await assert.rejects(tracker.confirm(adminId, { ...confirmation, assignmentId: "other" }), /assigned role/);
  await Promise.all([tracker.confirm(adminId, confirmation), tracker.confirm(adminId, confirmation)]);
  assert.deepEqual(await readConfirmedAdmissionEarnings(next.id, db), { admissions: 1, amountMinor: 50025n });
  const finance = createFinanceService(db);
  const wallet = (await finance.list(next.id)).records.find(w => w.assignmentId === confirmation.assignmentId)!;
  assert.equal(wallet.availableMinor, "50025");
  assert.equal((await finance.wallet(next.id, wallet.id, {})).ledger[0].trackerParticipantId, enrolledId);
  await assert.rejects(finance.wallet(contributor.id, wallet.id, {}));
  assert.equal((await readMonthlyEarnings(next.id, currentEarningsMonth("Asia/Kolkata"), undefined, db)).earnedMinor, 50025n);
  assert.equal((await tracker.read(next.id, { editId: enrolledId })).editing?.credit != null, true);
  await assert.rejects(tracker.save(next.id, { ...update, id: enrolledId, revision: 1 }), /read-only/);
  const duplicate = await tracker.save(next.id, { ...enrolment, requestId: randomUUID() });
  await assert.rejects(tracker.confirm(adminId, { ...confirmation, id: duplicate, admissionReference: "reg-123" }), /already been credited/);
  assert.equal(await db.niceJobsWalletLedger.count({ where: { walletId: wallet.id } }), 1);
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
  const joiner = await participant("auto-joiner");
  const joinRole = { ...post.terms.roles[0], id: randomUUID(), slots: 3, programmeIds: [design.id] };
  const joinJob = await createNiceJobsService(db).savePosting(publisher, { ...post, postingKey: randomUUID(), terms: { ...post.terms, roles: [joinRole] } });
  const draft = await applications.create(joiner.id, { versionId: joinJob.id, divisionId, postingRoleId: joinRole.id });
  const preview = (await recruitment.detail(joiner.id, draft.reference, true)).joiningTerms!;
  assert.equal(preview.values.jobTitle, joinRole.title);
  const preference = { reference: draft.reference, revision: draft.revision, digest: preview.digest };
  await assert.rejects(recruitment.setAutoJoin(first.id, preference));
  await assert.rejects(recruitment.setAutoJoin(joiner.id, { ...preference, digest: "0".repeat(64) }), /current joining terms/);
  await recruitment.setAutoJoin(joiner.id, preference);
  assert.equal(await matchJobOffer(db, joinJob.id, joiner.id), 1);
  const joinOffer = await db.niceJobsOffer.findFirstOrThrow({ where: { application: { reference: draft.reference } } });
  const placementCount = () => db.niceJobsAssignment.count({ where: { versionId: joinJob.id, profile: { personId: joiner.personId! } } });
  await db.niceJobsOffer.update({ where: { id: joinOffer.id }, data: { snapshot: JSON.stringify({ ...JSON.parse(joinOffer.snapshot), compensation: "Revised terms" }) } });
  await recruitment.processAutoJoins();
  assert.equal(await placementCount(), 0);
  await db.niceJobsOffer.update({ where: { id: joinOffer.id }, data: { snapshot: joinOffer.snapshot } });
  await db.niceJobsTemplate.update({ where: { publishedVersionId: joinJob.id }, data: { status: "ARCHIVED" } });
  await recruitment.processAutoJoins();
  assert.equal(await placementCount(), 0);
  await db.niceJobsTemplate.update({ where: { publishedVersionId: joinJob.id }, data: { status: "PUBLISHED", visibility: "INTERNAL" } });
  await recruitment.processAutoJoins();
  assert.equal(await placementCount(), 0);
  await db.niceJobsTemplate.update({ where: { publishedVersionId: joinJob.id }, data: { visibility: "PUBLIC" } });
  const original = await db.person.findUniqueOrThrow({ where: { id: joiner.personId! }, select: { metadata: true } });
  await db.person.update({ where: { id: joiner.personId! }, data: { metadata: null } });
  await recruitment.processAutoJoins();
  assert.equal(await placementCount(), 0);
  await db.person.update({ where: { id: joiner.personId! }, data: original });
  await Promise.all([recruitment.processAutoJoins(), recruitment.processAutoJoins()]);
  assert.equal(await placementCount(), 1);
  const joined = await applications.detail(joiner.id, draft.reference, true);
  assert.equal(joined.status, "OFFER_ACCEPTED");
  assert.equal(joined.jobAssigned, true);
  assert.equal(await db.niceJobsApplicationHistory.count({ where: { applicationId: joined.id, action: "ACCEPT_OFFER" } }), 1);
  const optedOut = await participant("auto-join-opt-out");
  const other = await applications.create(optedOut.id, { versionId: joinJob.id, divisionId, postingRoleId: joinRole.id });
  const consent = (await recruitment.detail(optedOut.id, other.reference, true)).joiningTerms!;
  await recruitment.setAutoJoin(optedOut.id, { reference: other.reference, revision: other.revision, digest: consent.digest });
  await recruitment.setAutoJoin(optedOut.id, { reference: other.reference, revision: other.revision + 1, digest: null });
  assert.equal(await matchJobOffer(db, joinJob.id, optedOut.id), 1);
  await recruitment.processAutoJoins();
  assert.equal((await applications.detail(optedOut.id, other.reference, true)).status, "OFFER");
  console.log("Admin-confirmed enrolment credited once, scoped to its assigned participant across wallet, profile and monthly earnings.");
  console.log("Auto-join consent, term changes, eligibility rechecks, opt-out and concurrent activation passed.");
  console.log("Automatic admission programme access, changing qualifications, Journey levels and read/write checks passed.");
  console.log("Job-scoped participant creation, updates, privacy, retries, archiving and assignment end passed.");
  console.log("Automatic matching, capacity, notification, decline, expiry, acceptance and replay passed.");
}
