import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createWorkforceCommandCenter } from "@server/services/nicejobs/command-center";
import type { LaunchOpportunityCode } from "@server/services/nicejobs/in-house-opportunity";
import { createReferralService } from "@server/services/nicejobs/referrals";

export async function checkEnquiryFunnel(db: PrismaClient, directorId: string, companyId: string, divisionId: string, advisorAssignmentId: string) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.protocol !== "postgresql:" || !["127.0.0.1", "localhost"].includes(url.hostname) || !/^\/nicejobs_test_[a-f0-9]{32}$/.test(url.pathname)) {
    throw new Error("The funnel fixture requires the disposable local test database");
  }
  const dates = { from: "2024-02-29", to: "2024-03-02" };
  async function expectFunnel(enquiries: number, recorded: number, verified: number, opportunity?: LaunchOpportunityCode, asOf?: Date) {
    const dashboard = createWorkforceCommandCenter(db, asOf && (() => asOf));
    const overview = await dashboard.executiveOverview(directorId, { divisionId }, { ...dates, opportunity });
    assert.deepEqual(overview.outcomes.enquiryFunnel, { ...dates, enquiries, recorded, verified }, opportunity ?? "All opportunities");
  }
  async function setIntakeDate(id: string, iso: string) {
    const createdAt = new Date(iso);
    await db.niceJobsLead.update({ where: { id }, data: { createdAt } });
    await db.niceJobsLeadActivity.updateMany({ where: { leadId: id, kind: "CREATE" }, data: { createdAt } });
  }
  const lead = (index: number) => db.niceJobsLead.findFirstOrThrow({
    where: { companyId, divisionId, externalReference: "demo-participant-enquiries:" + index },
  });
  const [anita, vikram, lina, staff] = await Promise.all([0, 1, 2, 3].map(lead));
  await setIntakeDate(anita.id, "2024-02-29T00:00:00.000Z");
  await setIntakeDate(lina.id, "2024-02-28T23:59:59.999Z");
  await setIntakeDate(vikram.id, "2024-03-03T00:00:00.000Z");
  await setIntakeDate(staff.id, "2024-03-01T12:00:00.000Z");
  await expectFunnel(1, 0, 0);
  await setIntakeDate(vikram.id, "2024-03-02T23:59:59.999Z");
  await expectFunnel(2, 0, 0);

  const referrals = createReferralService(db);
  const advisor = await db.niceJobsAssignment.findUniqueOrThrow({ where: { id: advisorAssignmentId } });
  const advisorReferral = await db.niceJobsReferralLink.create({ data: {
    companyId, versionId: advisor.versionId, assignmentId: advisor.id, destination: "https://example.invalid/funnel", token: randomUUID(),
  } });
  const mentor = await db.niceJobsAdmission.findUniqueOrThrow({
    where: { companyId_externalAdmissionId: { companyId, externalAdmissionId: "test-admission-3" } }, include: { referral: true },
  });
  const reviewerId = mentor.verifiedByUserId!;
  const admission = (token: string, enquiryId?: string) => ({
    token, enquiryId, externalAdmissionId: randomUUID(), eventReference: randomUUID(), evidenceReference: "Admission register",
  });
  await assert.rejects(referrals.record(directorId, admission(mentor.referral.token, anita.id)));
  await assert.rejects(referrals.record(directorId, admission(advisorReferral.token, staff.id)));
  await assert.rejects(referrals.record(reviewerId, admission(advisorReferral.token, anita.id)));

  // Legacy admissions may share a participant and an external ID with a lead. Only an explicit link advances it.
  const legacy = await referrals.record(directorId, { ...admission(mentor.referral.token), externalApplicationId: vikram.id });
  await referrals.decide(reviewerId, { id: legacy.id, decision: "VERIFIED", evidenceReference: "Independent legacy evidence" });
  await expectFunnel(2, 0, 0);
  // A stale link to another participant assignment must not leak into the original partner's figures.
  await db.niceJobsAdmission.update({ where: { id: legacy.id }, data: { enquiryId: anita.id } });
  await expectFunnel(1, 0, 0, "JOB-001");

  const linked = admission(advisorReferral.token, anita.id);
  const recorded = await referrals.record(directorId, linked);
  assert.equal(recorded.enquiryId, anita.id);
  assert.equal((await referrals.queue(directorId)).find(row => row.id === recorded.id)?.enquiryId, anita.id);
  assert.equal((await referrals.queue(reviewerId)).find(row => row.id === recorded.id)?.enquiryId, null);
  assert.equal((await referrals.record(directorId, linked)).id, recorded.id);
  await assert.rejects(referrals.record(directorId, { ...linked, enquiryId: lina.id }), /conflict/i);
  await referrals.record(directorId, admission(advisorReferral.token, anita.id));
  await expectFunnel(2, 1, 0);
  await referrals.decide(reviewerId, { id: recorded.id, decision: "VERIFIED", evidenceReference: "Independent admission register" });
  const mentorRecord = await referrals.record(directorId, admission(mentor.referral.token, vikram.id));
  await expectFunnel(1, 1, 1, "JOB-001");
  await expectFunnel(1, 1, 0, "JOB-DCM");
  await expectFunnel(2, 2, 1);
  await expectFunnel(2, 0, 0, undefined, new Date("2024-03-03T00:00:00.000Z"));

  const where = { id: mentorRecord.id };
  await db.niceJobsAdmission.update({ where, data: { status: "VERIFIED", verifiedByUserId: reviewerId, verifiedAt: new Date() } });
  await expectFunnel(1, 1, 0, "JOB-DCM");
  await db.niceJobsAdmission.update({ where, data: { verifiedByUserId: directorId, verificationEvidenceReference: "Unverified legacy claim" } });
  await expectFunnel(1, 1, 0, "JOB-DCM");
  const director = await db.user.findUniqueOrThrow({ where: { id: directorId }, select: { personId: true } });
  const alias = await db.user.create({ data: { email: randomUUID() + "@example.invalid", personId: director.personId } });
  await db.niceJobsAdmission.update({ where, data: { verifiedByUserId: alias.id } });
  await expectFunnel(1, 1, 0, "JOB-DCM");
  const beneficiary = await db.user.findFirstOrThrow({ where: { person: { niceJobsProfiles: { some: { assignments: { some: { id: mentor.referral.assignmentId } } } } } } });
  await db.niceJobsAdmission.update({ where, data: { verifiedByUserId: beneficiary.id } });
  await expectFunnel(1, 1, 0, "JOB-DCM");
  const otherProduct = await db.product.create({ data: { organizationId: companyId, name: "Other product", slug: randomUUID() } });
  const foreignTemplate = await db.niceJobsTemplate.create({ data: { companyId, productId: otherProduct.id, code: randomUUID() } });
  const foreignVersion = await db.niceJobsVersion.create({ data: { templateId: foreignTemplate.id, title: "Other product", number: 1 } });
  const foreignAssignment = await db.niceJobsAssignment.create({ data: { profileId: advisor.profileId, versionId: foreignVersion.id, divisionId } });
  const foreignLink = await db.niceJobsReferralLink.create({ data: { companyId, versionId: foreignVersion.id, assignmentId: foreignAssignment.id, destination: "https://example.invalid", token: randomUUID() } });
  await assert.rejects(referrals.record(directorId, admission(foreignLink.token)), /unavailable/i);
  const foreignAdmission = await db.niceJobsAdmission.create({ data: { companyId, referralId: foreignLink.id, externalAdmissionId: randomUUID(), eventReference: randomUUID(), evidenceReference: "Other product", recordedByUserId: directorId } });
  await assert.rejects(referrals.decide(reviewerId, { id: foreignAdmission.id, decision: "VERIFIED", evidenceReference: "Other product" }), /unavailable/i);
  console.log("Verified enquiry cohort boundaries, original partner, explicit recording, independent verification, replay and access.");
}
