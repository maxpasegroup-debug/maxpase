import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createAdvisorTraining } from "../services/nicejobs/advisor-training";
import { pbaPracticeLesson } from "../services/nicejobs/advisor-lesson";
import { createContentFiles } from "../services/nicejobs/content-files";
import { openTestBucket } from "./test-r2-bucket";

export async function checkAdvisorTraining(db: PrismaClient, director: string, roleId: string, division: string, otherDivision: string, advisorPerson: string, otherUser: string) {
  const account = await db.user.findFirstOrThrow({ where: { personId: advisorPerson } });
  const permissions = await db.permission.findMany({ where: { key: { in: ["nicejobs.orientation.manage", "nicejobs.onboarding.read", "nicejobs.ojt.review"] } } });
  await db.rolePermission.createMany({ data: permissions.map(p => ({ roleId, permissionId: p.id })), skipDuplicates: true });
  const { storage, close } = await openTestBucket();
  const files = createContentFiles(db, storage);
  const lessons = createAdvisorTraining(db, files);
  try {
    const pdf = await files.upload(director, { organizationId: division, idempotencyKey: randomUUID(), filename: "pba-guide.pdf", mime: "application/pdf" },
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"));
    const image = await files.upload(director, { organizationId: division, idempotencyKey: randomUUID(), filename: "campus.png", mime: "image/png" },
      Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WTlFWwAAAAASUVORK5CYII=", "base64"));
    const course = { ...pbaPracticeLesson, id: randomUUID(), divisionId: division,
      resources: [...pbaPracticeLesson.resources, { title: "Programme guide", kind: "file", value: pdf.id }, { title: "Campus", kind: "file", value: image.id }] };
    await assert.rejects(lessons.publish(director, { ...course, divisionId: otherDivision }));
    await assert.rejects(lessons.publish(account.id, course));
    await lessons.publish(director, course);
    assert.equal((await lessons.assigned(account.id)).lessons[0]?.title, course.title);
    assert.deepEqual((await lessons.assigned(otherUser)).lessons, []);
    assert.equal((await lessons.attachment(account.id, course.id, pdf.id, false)).filename, "pba-guide.pdf");
    await assert.rejects(lessons.attachment(otherUser, course.id, pdf.id, false));
    await assert.rejects(lessons.attachment(account.id, course.id, randomUUID(), false));
    const practice = { lessonId: course.id, attempt: 1, response: "Which parts of the programme would you like to learn about?" };
    await assert.rejects(lessons.submit(otherUser, practice));
    const saves = await Promise.allSettled([lessons.submit(account.id, practice), lessons.submit(account.id, practice)]);
    assert.equal(saves.filter(s => s.status === "fulfilled").length, 1);
    const first = (await lessons.management(director, division)).pending[0];
    assert.equal(first.advisorId, account.id);
    assert.equal(first.response, practice.response);
    const feedback = "Explain one programme detail using the overview, then ask about the learner’s goal.";
    await assert.rejects(lessons.decide(account.id, { id: first.id, status: "COMPLETE", feedback }));
    await lessons.decide(director, { id: first.id, status: "REVISION", feedback });
    assert.equal((await lessons.assigned(account.id)).lessons[0].attempts[0].feedback, feedback);
    await assert.rejects(lessons.decide(director, { id: first.id, status: "COMPLETE", feedback: "Late review" }));
    await lessons.submit(account.id, { ...practice, attempt: 2, response: "PBA is offered by AIRA Startup Skool. Which learning goal would you like to discuss?" });
    const second = (await lessons.management(director, division)).pending[0];
    await lessons.decide(director, { id: second.id, status: "COMPLETE", feedback: "Clear explanation and a useful question." });
    const completed = (await lessons.assigned(account.id)).lessons[0];
    assert.deepEqual(completed.attempts.map(a => a.status), ["COMPLETE", "REVISION"]);
    assert.equal(completed.resources.length, course.resources.length);
    assert.deepEqual(completed.resources.find(resource => resource.value === image.id),
      { title: "Campus", kind: "file", value: image.id, mediaType: "IMAGE" });
    await assert.rejects(lessons.attachment(otherUser, course.id, image.id, false));
    await assert.rejects(lessons.submit(account.id, { ...practice, attempt: 3 }));
    assert.equal((await lessons.management(director, division)).pending.length, 0);
    console.log("Verified role-assigned advisor lessons, private resources, concurrent submissions, revisions, completion and feedback.");
  } finally { await close(); }
}

// Run the same workflow for an advisor who has accepted an offer and is still onboarding.
export async function checkEnrolledAdvisor(db: PrismaClient, director: string, roleId: string, companyId: string, divisionId: string, productId: string) {
  const otherArea = await db.organization.findUniqueOrThrow({ where: { slug: "aira-labs" } });
  const role = await db.role.create({ data: { name: "Advisor trainee", key: "qa-training-self", organizationId: divisionId,
    permissions: { create: ["organization.read", "nicejobs.application.self", "nicejobs.onboarding.self"].map(key => ({ permission: { connect: { key } } })) } } });
  const advisor = await db.user.create({ data: { email: "advisor-training@example.invalid", person: { create: { displayName: "Advisor trainee",
    memberships: { create: { organizationId: divisionId, roles: { create: { roleId: role.id } } } } } } } });
  const outsider = await db.user.create({ data: { email: "training-outsider@example.invalid", person: { create: { displayName: "Another participant" } } } });
  const template = await db.niceJobsTemplate.create({ data: { companyId, productId, code: "JOB-001" } });
  const version = await db.niceJobsVersion.create({ data: { templateId: template.id, number: 1, title: "Academic Advisor", areas: { create: { divisionId } } } });
  const application = await db.niceJobsApplication.create({ data: { versionId: version.id, companyId, divisionId,
    candidateId: advisor.personId!, creatorUserId: advisor.id, status: "OFFER_ACCEPTED" } });
  const offer = await db.niceJobsOffer.create({ data: { applicationId: application.id, number: 1, status: "ACCEPTED", acceptedAt: new Date(), snapshot: "{}", createdByUserId: director } });
  const plan = await db.niceJobsTrainingPlan.create({ data: { versionId: version.id, configuration: "{}", fingerprint: "qa-training" } });
  const onboarding = await db.niceJobsOnboarding.create({ data: { applicationId: application.id, offerId: offer.id, planId: plan.id } });
  await checkAdvisorTraining(db, director, roleId, divisionId, otherArea.id, advisor.personId!, outsider.id);
  await db.niceJobsOnboarding.update({ where: { id: onboarding.id }, data: { status: "CANCELLED" } });
  assert.deepEqual((await createAdvisorTraining(db).assigned(advisor.id)).lessons, []);
}
