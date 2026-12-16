import type { Prisma, PrismaClient } from "@prisma/client";
import { profileMatchesJob } from "@client/lib/job-offer-matching";
import { prisma } from "@server/models/db";
import { AccessError, createNiceJobsAccessContext } from "@server/services/authorization/engine";
import { operationalEvent, notify } from "@server/services/domain/operational-events";
import { createApplicationService } from "./applications";
import { automaticOfferPolicy, matchedParticipantScope, matchOfferDays, matchOfferEvent } from "./automatic-offer-policy";
import { journeyProfile } from "./journey-profile";
import { formatJobBonus, formatProgrammeDuration } from "@client/lib/posting-terms";
import { lockPublishedPosting, postingVacancies } from "./posting-vacancies";

const versionInclude = { template: { include: { product: true } }, areas: { include: { division: true } } } as const;

const published = { status: "PUBLISHED", publishedAt: { not: null }, publishedFor: { is: {
  visibility: "PUBLIC", status: "PUBLISHED", company: { slug: "aira-skill-city", status: "ACTIVE" },
  product: { slug: "nice-jobs", status: "ACTIVE", division: { slug: "aira-career-hub", status: "ACTIVE" } },
} } } satisfies Prisma.NiceJobsVersionWhereInput;

export async function matchJobOffer(client: PrismaClient, versionId: string, userId: string) {
  const core = createApplicationService(client).internal;
  return client.$transaction(async db => {
    const version = await db.niceJobsVersion.findFirst({ where: { ...published, id: versionId }, include: versionInclude });
    if (!version) return 0;
    const policy = automaticOfferPolicy(version), division = version.areas[0]?.division;
    const { companyId, product } = version.template;
    if (!policy || !product.divisionId || division?.status !== "ACTIVE" || division.parentId !== companyId ||
        division.type !== "DIVISION" || policy.profile.legalEmployer.organizationId !== companyId) return 0;
    const candidate = await db.user.findFirst({ where: { id: userId, ...matchedParticipantScope(product.divisionId, division.id) },
      select: { person: { select: { id: true, displayName: true, metadata: true } } } });
    const person = candidate?.person, profile = journeyProfile(person?.metadata ?? null).applicant;
    if (!person || !profile || !profileMatchesJob(policy.criteria, profile)) return 0;
    const boundary = await core.boundary(db, userId, true);
    if (!await lockPublishedPosting(db, version)) return 0;
    const occupied = await db.niceJobsAssignment.findFirst({ where: { profile: { personId: person.id }, status: { not: "ENDED" } }, select: { id: true } });
    if (occupied) return 0;
    const roles = (await postingVacancies(db, version, policy.roles))!;
    const prior = await db.niceJobsApplication.findMany({ where: { candidateId: person.id, area: { version: { templateId: version.templateId } },
      postingRoleId: { in: roles.map(role => role.id) } }, select: { id: true, versionId: true, revision: true, status: true,
        submittedAt: true, postingRoleId: true, divisionId: true, eligibilityStatus: true, screeningStatus: true } });
    const pending = roles.filter(role => {
      const records = prior.filter(row => row.postingRoleId === role.id);
      if (!records.length) return role.remaining > 0;
      const [row] = records;
      return records.length === 1 && row.versionId === version.id && row.divisionId === division.id &&
        ["DRAFT", "SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING", "SHORTLISTED"].includes(row.status) &&
        row.eligibilityStatus !== "INELIGIBLE" && row.screeningStatus !== "FAILED" && (role.remaining > 0 || !!row.submittedAt);
    });
    if (!pending.length) return 0;
    const levels = pending.some(role => role.minimumCompletedLevels > 0) ? await core.completedLevels(db, boundary) : 0;
    const matches = pending.filter(role => role.minimumCompletedLevels <= levels);
    if (!matches.length) return 0;
    const publication = await db.operationalEvent.findFirst({ where: { eventType: "nicejobs.job.published", entityType: "NiceJobsVersion",
      entityId: version.id, organizationId: companyId, status: "SUCCEEDED", audit: { result: "SUCCESS" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { actorUserId: true } });
    const publisher = publication?.actorUserId;
    if (!publisher) return 0;
    const issuer = await createNiceJobsAccessContext(publisher, db, undefined, { organizationId: companyId });
    if (!issuer.active || !issuer.user?.personId || issuer.user.personId === person.id ||
        !(await issuer.decide("nicejobs.offer.issue", { organizationId: division.id })).allowed) return 0;
    const canNotify = (await boundary.ctx.decide("notification.read", { organizationId: product.divisionId })).allowed;
    for (const role of matches) {
      const now = new Date();
      // An invitation has no submission date. The active offer reserves one vacancy until its deadline.
      const existing = prior.find(row => row.postingRoleId === role.id);
      const application = existing ? await db.niceJobsApplication.update({ where: { id: existing.id, revision: existing.revision, status: existing.status },
        data: { status: "OFFER", eligibilityStatus: "ELIGIBLE", revision: { increment: 1 } } }) : await db.niceJobsApplication.create({ data: { candidateId: person.id, creatorUserId: userId, companyId,
        versionId, divisionId: division.id, postingRoleId: role.id, activeKey: [person.id, versionId, role.id].join(":"),
        status: "OFFER", eligibilityStatus: "ELIGIBLE" } });
      const snapshot = { automaticMatch: true, documentKind: "EMPLOYMENT_OFFER", title: role.title + " offer",
        candidateName: person.displayName, company: policy.profile.legalEmployer.legalName, division: division.name,
        classification: policy.profile.employmentType, engagement: version.engagement, jobTitle: role.title, jobVersion: version.number,
        programmeDuration: policy.programmeDuration && formatProgrammeDuration(policy.programmeDuration),
        bonus: role.bonus && formatJobBonus(role.bonus),
        expectations: version.description, compensation: policy.profile.compensation.text, incentives: role.incentive,
        location: policy.profile.location.text, workArrangement: policy.profile.workArrangement, terms: policy.profile.eligibility,
        minimumCompletedLevels: role.minimumCompletedLevels, validityDays: matchOfferDays, declineReasonRequired: false };
      const offer = await db.niceJobsOffer.create({ data: { applicationId: application.id, activeKey: application.id, number: 1,
        status: "ISSUED", issuedAt: now, expiresAt: new Date(now.getTime() + matchOfferDays * 86_400_000),
        snapshot: JSON.stringify(snapshot), createdByUserId: publisher } });
      const evidence = { offerReference: offer.reference, versionId, postingRoleId: role.id, completedLevels: levels };
      const event = await operationalEvent(db, { actorUserId: null, organizationId: division.id, action: "nicejobs.offer.auto_issued",
        entityType: "NiceJobsApplication", entityId: application.id, result: "SUCCESS", reference: matchOfferEvent(offer.reference),
        metadata: { ...evidence, publisher } });
      await db.niceJobsApplicationHistory.create({ data: { applicationId: application.id, revision: application.revision, eventId: event.id,
        action: "AUTO_ISSUE_OFFER", previousState: existing?.status ?? "MATCHED", nextState: "OFFER", evidence: JSON.stringify(evidence) } });
      if (canNotify) await notify(db, publisher, userId, { organizationId: product.divisionId, resourceType: "NICE_JOBS_APPLICATION",
        resourceId: application.id }, "NICE_JOBS_APPLICATION", "New job offer", `Your profile matches ${role.title}. Review your offer in My Applications.`,
        matchOfferEvent(offer.reference));
    }
    return matches.length;
  }, { timeout: 30_000 });
}

// Keyset pages include offline participants and reconsider changed profiles, new publications and released vacancies.
export async function processMatchingOffers(client: PrismaClient = prisma) {
  const expired = await client.niceJobsOffer.findMany({ where: {
    status: { in: ["ISSUED", "VIEWED"] }, expiresAt: { lte: new Date() }, activeKey: { not: null },
    application: { status: "OFFER", history: { some: { action: "AUTO_ISSUE_OFFER" } } },
  }, orderBy: { expiresAt: "asc" }, take: 100, select: { id: true, revision: true, reference: true,
    application: { select: { id: true, divisionId: true } } } });
  for (const offer of expired) await client.$transaction(async db => {
    const app = offer.application;
    const changed = await db.niceJobsOffer.updateMany({ where: { id: offer.id, revision: offer.revision, activeKey: app.id,
      status: { in: ["ISSUED", "VIEWED"] } }, data: { status: "EXPIRED", activeKey: null, revision: { increment: 1 } } });
    if (!changed.count) return;
    const updated = await db.niceJobsApplication.update({ where: { id: app.id, status: "OFFER" },
      data: { status: "CLOSED", activeKey: null, revision: { increment: 1 }, candidateMessage: "The offer expired." } });
    const event = await operationalEvent(db, { actorUserId: null, organizationId: app.divisionId, action: "nicejobs.offer.auto_expired",
      entityType: "NiceJobsApplication", entityId: app.id, result: "SUCCESS", metadata: { offerReference: offer.reference } });
    await db.niceJobsApplicationHistory.create({ data: { applicationId: app.id, revision: updated.revision, eventId: event.id,
      action: "EXPIRE_OFFER", previousState: "OFFER", nextState: "CLOSED" } });
  });
  let afterVersion = "";
  for (;;) {
    const versions = await client.niceJobsVersion.findMany({ where: { ...published, id: { gt: afterVersion }, configuration: { contains: '"matching"' } },
      include: versionInclude, orderBy: { id: "asc" }, take: 20 });
    for (const version of versions) {
      afterVersion = version.id;
      const policy = automaticOfferPolicy(version), careerId = version.template.product.divisionId;
      if (!policy || !careerId) continue;
      let afterUser = "";
      for (;;) {
        const available = await postingVacancies(client, version, policy.roles);
        const hasVacancy = available?.some(role => role.remaining > 0);
        const waiting = hasVacancy ? {} : { niceJobsApplications: { some: { versionId: version.id, submittedAt: { not: null },
          status: { in: ["SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING", "SHORTLISTED"] } } } };
        const users = await client.user.findMany({ where: { ...matchedParticipantScope(careerId, version.areas[0].divisionId), ...waiting, id: { gt: afterUser } },
          select: { id: true }, orderBy: { id: "asc" }, take: 25 });
        for (const user of users) {
          afterUser = user.id;
          try { await matchJobOffer(client, version.id, user.id); }
          catch (error) {
            if (!(error instanceof AccessError)) console.warn("NiceJobs will retry an automatic job match", { versionId: version.id, userId: user.id });
          }
        }
        if (users.length < 25) break;
      }
    }
    if (versions.length < 20) return;
  }
}

export function startJobMatching() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await processMatchingOffers(); }
    catch { console.warn("NiceJobs job matching temporarily unavailable"); }
    finally { busy = false; }
  };
  void tick();
  const timer = setInterval(() => void tick(), 30_000);
  timer.unref();
  return timer;
}
