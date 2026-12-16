import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createApplicationService } from "../services/nicejobs/applications";
import { matchJobOffer, processMatchingOffers } from "../services/nicejobs/automatic-offers";
import { createNiceJobsService } from "../services/nicejobs/service";
import { createRecruitmentService } from "../services/nicejobs/recruitment";
import { applicantRoleKey, applicantPermissionKeys } from "../services/nicejobs/applicant-access";

export async function checkAutomaticOffers(db: PrismaClient, publisher: string, directorRole: string, divisionId: string) {
  const applications = createApplicationService(db), recruitment = createRecruitmentService(db);
  const jobKeys = ["nicejobs.job.create", "nicejobs.job.edit", "nicejobs.job.publish", "nicejobs.offer.issue", "person.read"];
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
  const postingRoleId = randomUUID();
  const post = { intent: "publish", postingKey: randomUUID(), revision: 0, divisionId, engagement: "INTERNSHIP",
    title: "Studio", description: "Work in the studio.", terms: { companyName: "Test studio", eligibility: "", incentives: "",
      location: "Remote", workArrangement: "REMOTE", compensation: "INR 500 per task", matching: { minimumDailyMinutes: 60, education: "Diploma or ITI" },
      programmeDuration: { amount: 1, unit: "months" },
      roles: [{ id: postingRoleId, title: "Studio assistant", incentive: "INR 500", slots: 1,
        bonus: { amountINR: "125.50", condition: "Complete the studio induction" } },
        { id: randomUUID(), title: "Senior assistant", incentive: "INR 600", slots: 1, minimumCompletedLevels: 5 }] } };
  const job = await createNiceJobsService(db).savePosting(publisher, post);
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
  const decision = { reference: app.reference, revision: app.revision, offerReference: app.offers[0].reference, recordRevision: app.offers[0].revision };
  await assert.rejects(recruitment.mutate(next.id, { ...decision, operation: "ACCEPT_OFFER", acceptTerms: true }));
  await recruitment.mutate(winner.id, { ...decision, operation: "DECLINE_OFFER" });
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
  const expiryJob = await createNiceJobsService(db).savePosting(publisher, { ...post, postingKey: randomUUID(),
    terms: { ...post.terms, roles: [{ ...post.terms.roles[0], id: randomUUID() }] } });
  assert.equal(await matchJobOffer(db, expiryJob.id, winner.id), 1);
  const invitation = await db.niceJobsOffer.findFirstOrThrow({ where: { application: { versionId: expiryJob.id, creatorUserId: winner.id } } });
  await db.niceJobsOffer.update({ where: { id: invitation.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await processMatchingOffers(db);
  assert.equal((await db.niceJobsOffer.findUniqueOrThrow({ where: { id: invitation.id } })).status, "EXPIRED");
  assert.equal(await db.niceJobsAssignment.count({ where: { versionId: expiryJob.id } }), 0);
  const replacement = await participant("replacement");
  assert.equal(await matchJobOffer(db, expiryJob.id, replacement.id), 1);
  console.log("Automatic matching, capacity, notification, decline, expiry, acceptance and replay passed.");
}
