import { automaticOfferPolicy, matchedOfferTerms, matchedParticipantScope, matchOfferEvent } from "./automatic-offer-policy";
import { profileMatchesJob } from "@client/lib/job-offer-matching";
import { journeyProfile } from "./journey-profile";
import { formatJobBonus, formatProgrammeDuration } from "@client/lib/posting-terms";
import { lockPublishedPosting } from "./posting-vacancies";
import { acceptedOfferEvidence, joinTermsDigest } from "./offer-acceptance";
import { createOfferDelivery, offerReceiptKey } from "./offer-delivery";
import { readTransaction } from "@server/models/read-transaction";
import { PrismaClient, type Prisma } from "@prisma/client";
import { prisma } from "@server/models/db";
import { AccessError, createNiceJobsAccessContext } from "@server/services/authorization/engine";
import { createOperationsService } from "@server/services/domain/operations-service";
import { notify, operationalEvent } from "@server/services/domain/operational-events";
import { createApplicationService } from "./applications";
import { configuration, NiceJobsError } from "./input";
import { opportunityProfile, publicationIssues } from "./opportunity-configuration";
import { requirePreOffer } from "./pre-offer";
import { provisionOfferAssignment } from "./assignment-provision";
import { formConfiguration } from "./application-configuration";
import { createNiceJobsService } from "./service";
import * as input from "./recruitment-input";
import { z } from "zod";
import { programmeOfferSummary, requireOfferProgramme } from "./training-programme";

type JoiningTerms = Record<string, unknown> & {
  preOffer?: Awaited<ReturnType<typeof requirePreOffer>>;
  programme?: ReturnType<typeof programmeOfferSummary>;
};

const interviewInclude = { interviewers: { take: 10, include: { evaluation: true, user: { select: { person: { select: { displayName: true } } } } } } } satisfies Prisma.NiceJobsInterviewInclude;
export function createRecruitmentService(client: PrismaClient = prisma, now: () => Date = () => new Date()) {
  const core = createApplicationService(client).internal, operations = createOperationsService(client);
  type B = Awaited<ReturnType<typeof core.boundary>>;
  type App = Awaited<ReturnType<typeof core.load>>;
  type Interview = Prisma.NiceJobsInterviewGetPayload<{ include: typeof interviewInclude }>;
  const config = (a: App) => a.area.version.configuration ? configuration.parse(JSON.parse(a.area.version.configuration)) : null;
  function interviewConfig(a: App) {
    const parsed = input.interviewConfiguration.safeParse(config(a)?.interview);
    if (!parsed.success) throw new NiceJobsError("Interview not configured"); return parsed.data;
  }
  function offerConfig(a: App) {
    const parsed = input.offerConfiguration.safeParse(config(a)?.offer);
    if (!parsed.success) throw new NiceJobsError("Offer not configured"); return parsed.data;
  }
  function publishedOfferTerms(a: App, c: z.infer<typeof input.offerConfiguration>) {
    const profile = opportunityProfile(a.area.version.configuration);
    const posting = config(a)?.posting;
    const job = posting?.roles?.find(role => role.id === a.postingRoleId);
    return {
      programmeDuration: posting?.programmeDuration && formatProgrammeDuration(posting.programmeDuration),
      bonus: job?.bonus && formatJobBonus(job.bonus), termsFormat: 2, classification: profile?.employmentType,
      title: c.title, reference: c.reference ?? null, documentKind: c.documentKind,
      partnerAgreement: a.area.version.engagement === "INDEPENDENT_PARTNER" ? profile?.partnerAgreement : null,
      company: profile?.legalEmployer.legalName ?? a.company.name, division: profile?.divisionLabel ?? a.area.division.name,
      jobTitle: job?.title ?? a.area.version.title, jobVersion: a.area.version.number, engagement: a.area.version.engagement,
      ...c.content, compensation: c.content.compensation ?? profile?.compensation.text ?? null,
      incentives: c.content.incentives ?? job?.incentive ?? profile?.incentives.text ?? null,
      validityDays: c.validityDays, declineReasonRequired: c.declineReasonRequired,
    };
  }

  async function joiningTerms(db: Prisma.TransactionClient, a: App): Promise<JoiningTerms | null> {
    const version = a.area.version;
    if (version.template.status !== "PUBLISHED" || version.template.publishedVersionId !== version.id ||
        version.template.visibility !== "PUBLIC" || version.status !== "PUBLISHED" || !version.publishedAt ||
        !["DRAFT", "ORIENTATION_INVITED", "SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING", "SHORTLISTED",
          "INTERVIEW", "MANAGEMENT_REVIEW", "APPROVED", "OFFER"].includes(a.status)) return null;
    if (a.status === "OFFER") {
      const offer = await db.niceJobsOffer.findFirst({ where: { applicationId: a.id, activeKey: a.id, issuedAt: { not: null },
        status: { in: ["ISSUED", "VIEWED"] }, OR: [{ expiresAt: null }, { expiresAt: { gt: now() } }] }, select: { snapshot: true } });
      const terms: JoiningTerms | null = offer && JSON.parse(offer.snapshot);
      return terms?.documentKind === "EMPLOYMENT_OFFER" ? terms : null;
    }
    const match = automaticOfferPolicy(version);
    if (match) {
      const role = match.roles.find(r => r.id === a.postingRoleId);
      return role ? matchedOfferTerms(version, match, role, a.candidate.displayName, a.area.division.name) : null;
    }
    const configured = input.offerConfiguration.safeParse(config(a)?.offer);
    if (!configured.success || configured.data.documentKind !== "EMPLOYMENT_OFFER" || !configured.data.content.terms) return null;
    try {
      const base = publishedOfferTerms(a, configured.data);
      const preOffer = await requirePreOffer(db, a.id, version.configuration);
      const programme = programmeOfferSummary(version.configuration, a.versionId);
      const employer = opportunityProfile(version.configuration)?.legalEmployer;
      if (preOffer && !employer?.legalName) return null;
      return { ...base, ...(programme && { programme }), ...((preOffer || programme) && { candidateName: a.candidate.displayName }),
        ...(preOffer && { preOffer, company: employer!.legalName, legalEmployer: { organizationId: a.companyId, legalName: employer!.legalName } }) };
    } catch (error) {
      if (error instanceof NiceJobsError) return null;
      throw error;
    }
  }

  async function setAutoJoin(userId: string, raw: unknown) {
    const request = z.object({ reference: z.uuid(), revision: z.number().int().min(0), digest: z.string().regex(/^[a-f0-9]{64}$/).nullable() }).strict().parse(raw);
    return client.$transaction(async db => {
      const b = await core.boundary(db, userId, true), a = await core.load(db, b, request.reference, true);
      if (a.creatorUserId !== userId || a.revision !== request.revision) throw new NiceJobsError("Your application changed. Refresh before retrying.");
      if (request.digest) {
        const terms = await joiningTerms(db, a);
        if (!terms || joinTermsDigest(terms) !== request.digest) throw new NiceJobsError("Review the current joining terms before enabling automatic joining.");
      }
      if (request.digest !== a.autoJoinTermsDigest) {
        await advance(db, b, a, request.digest ? "ENABLE_AUTO_JOIN" : "DISABLE_AUTO_JOIN", a.status, undefined,
          { termsDigest: request.digest }, { autoJoinTermsDigest: request.digest });
      }
      return { reference: a.reference, message: request.digest ? "Automatic joining enabled for this job." : "Automatic joining turned off." };
    });
  }
  function available(a: App) {
    if (a.area.version.status !== "PUBLISHED" || !a.area.version.publishedAt || a.area.version.template.status !== "PUBLISHED" || ["REJECTED", "WITHDRAWN", "CLOSED", "OFFER_DECLINED"].includes(a.status)) throw new NiceJobsError("This application is not available for this action");
  }
  async function permission(b: B, a: App, key: string) { await b.ctx.requireAccess(key, { organizationId: a.divisionId }); }
  async function advance(db: Prisma.TransactionClient, b: B, a: App, operation: string, status = a.status, reason?: string, evidence?: Prisma.InputJsonObject, patch: Prisma.NiceJobsApplicationUncheckedUpdateManyInput = {}) {
    const changed = await db.niceJobsApplication.updateMany({ where: { id: a.id, revision: a.revision, status: a.status }, data: { ...patch, status, revision: { increment: 1 } } });
    if (changed.count !== 1) throw new NiceJobsError("Application changed. Refresh before retrying.");
    const updated = await core.load(db, b, a.reference, a.candidateId === b.personId);
    await core.record(db, b, updated, operation, a.status, reason, evidence);
    return updated;
  }
  async function getInterview(db: Prisma.TransactionClient, a: App, reference?: string) {
    const i = await db.niceJobsInterview.findFirst({ where: { applicationId: a.id }, include: interviewInclude, orderBy: { number: "desc" } });
    if (reference && i?.reference !== reference) throw new NiceJobsError("Only the latest interview round is actionable");
    if (!i) throw new AccessError("Interview unavailable"); return i;
  }
  async function getOffer(db: Prisma.TransactionClient, a: App, reference?: string) {
    const o = await db.niceJobsOffer.findFirst({ where: { applicationId: a.id, ...(reference ? { reference } : {}) }, orderBy: { number: "desc" } });
    if (!o) throw new AccessError("Offer unavailable"); return o;
  }
  async function updateInterview(db: Prisma.TransactionClient, i: Interview, revision: number | undefined, patch: Prisma.NiceJobsInterviewUpdateManyMutationInput) {
    if (revision !== i.revision) throw new NiceJobsError("Interview changed. Refresh before retrying.");
    const changed = await db.niceJobsInterview.updateMany({ where: { id: i.id, revision, status: i.status }, data: { ...patch, revision: { increment: 1 } } });
    if (changed.count !== 1) throw new NiceJobsError("Interview changed. Refresh before retrying.");
  }
  async function panel(db: Prisma.TransactionClient, b: B, a: App, ids: string[], c: ReturnType<typeof interviewConfig>) {
    if (ids.length < c.minInterviewers || ids.length > c.maxInterviewers) throw new NiceJobsError("Check the configured interviewer count");
    const people = new Set<string>();
    const rows = [];
    for (const userId of ids) {
      const ctx = await createNiceJobsAccessContext(userId, db, undefined, { organizationId: b.company.id });
      if (!ctx.active || !ctx.user?.personId || ctx.user.personId === a.candidateId || people.has(ctx.user.personId)) throw new AccessError("Invalid independent interviewer");
      for (const key of ["nicejobs.interview.read", "nicejobs.interview.evaluate", "nicejobs.application.read"]) await ctx.requireAccess(key, { organizationId: a.divisionId });
      people.add(ctx.user.personId); rows.push({ userId, personId: ctx.user.personId });
    }
    return rows;
  }
  function validateEvaluation(c: ReturnType<typeof interviewConfig>, data: z.infer<typeof input.recruitmentInput>) {
    const questions = c.questions.filter(q => q.active), answers = data.answers ?? {}, scores = data.scores ?? {};
    if (!questions.length || !data.recommendation || !data.reason) throw new NiceJobsError("Evaluation not configured or incomplete");
    if (Object.keys(answers).some(k => !questions.some(q => q.key === k)) || Object.keys(scores).some(k => !questions.some(q => q.key === k)) || new TextEncoder().encode(JSON.stringify(answers)).byteLength > 64000) throw new NiceJobsError("Unexpected evaluation fields");
    for (const q of questions) {
      const answer = answers[q.key], score = scores[q.key];
      if (q.required && (answer === undefined || answer === "" || Array.isArray(answer) && !answer.length || score === undefined)) throw new NiceJobsError("Required interview answer and score: " + q.question);
      if (answer === undefined) { if (score !== undefined) throw new NiceJobsError("Score requires an answer"); continue; }
      const valid = q.type === "TEXT" ? typeof answer === "string" : q.type === "YES_NO" ? typeof answer === "boolean" : q.type === "RATING" ? typeof answer === "number" && answer >= 0 && answer <= 10 : q.type === "SINGLE_SELECT" ? typeof answer === "string" && q.options?.includes(answer) : Array.isArray(answer) && new Set(answer).size === answer.length && answer.every(v => q.options?.includes(v));
      if (!valid) throw new NiceJobsError("Invalid interview answer: " + q.question);
    }
    const total = questions.reduce((sum, q) => sum + q.weight, 0);
    return questions.reduce((sum, q) => sum + (scores[q.key] ?? 0) / 10 * q.weight, 0) / total * 100;
  }
  function evaluationComplete(i: Interview, c: ReturnType<typeof interviewConfig>) { return !c.evaluationRequired || i.interviewers.length >= c.minInterviewers && i.interviewers.every(p => p.evaluation); }
  async function policy(db: Prisma.TransactionClient, a: App) {
    const management = input.managementConfiguration.safeParse(config(a)?.management);
    const id = management.success ? management.data.policies.find(p => p.divisionId === a.divisionId)?.controlPointId : undefined;
    const p = id ? await db.controlPoint.findUnique({ where: { id }, include: { rules: { take: 101 } } }) : null;
    if (!p || p.status !== "ACTIVE" || p.organizationId !== a.divisionId || p.projectId || p.allowSelfApproval || !["APPROVAL", "HUMAN_DECISION"].includes(p.kind) || p.requiredPermission !== "nicejobs.management.approve" || !p.rules.length || p.rules.length > 100 || p.rules.some(r => r.requiredPermission !== "nicejobs.management.approve")) throw new NiceJobsError("Independent management approval policy not configured");
    return p;
  }
  async function approvalValid(db: Prisma.TransactionClient, a: App) {
    const p = await policy(db, a);
    const r = a.reviewRequestId ? await db.operationalRequest.findUnique({ where: { id: a.reviewRequestId } }) : null;
    if (!r || r.resourceType !== "NICE_JOBS_RECRUITMENT" || r.resourceId !== a.id || r.organizationId !== a.divisionId || r.controlPointId !== p.id || !await operations.approvedAuthority(db, r.id)) throw new NiceJobsError("Current independent management approval required");
  }
  async function managerNotification(db: Prisma.TransactionClient, b: B, a: App, userId: string, title: string) {
    const ctx = await createNiceJobsAccessContext(userId, db, undefined, { organizationId: b.company.id });
    const scope = { organizationId: a.divisionId };
    if (!ctx.active || !ctx.user?.personId || ctx.user.personId === a.candidateId || !(await ctx.decide("notification.read", scope)).allowed || !(await ctx.decide("nicejobs.application.read", scope)).allowed) return;
    await notify(db, b.ctx.user!.id, userId, { ...scope, resourceType: "NICE_JOBS_RECRUITMENT", resourceId: a.id }, "NICE_JOBS_RECRUITMENT", title, a.applicationId ?? "Application update", `recruitment:${a.reference}:${a.revision}:${userId}`);
  }
  const offerDelivery = createOfferDelivery(client, now);
  async function deliverOffer(userId: string, applicationReference: string, offerReference: string, own = false) {
    const target = await readTransaction(client, async db => {
      const boundary = await core.boundary(db, userId, own);
      const application = await core.load(db, boundary, applicationReference, own);
      if (!own) {
        await permission(boundary, application, "nicejobs.offer.read");
        await permission(boundary, application, "nicejobs.offer.issue");
        if (application.candidateId === boundary.personId) throw new AccessError("Independent issuer required");
      }
      const offer = await getOffer(db, application, offerReference);
      const accepted = offer.status === "ACCEPTED" && !!offer.acceptedAt;
      if (offer.activeKey !== application.id || !offer.issuedAt || (own && !accepted) ||
          (!accepted && (!["ISSUED", "VIEWED"].includes(offer.status) || (offer.expiresAt && offer.expiresAt <= now()))))
        throw new NiceJobsError("Select an active issued or accepted offer.");
      if (await db.operationalEvent.findUnique({ where: { reference: offerReceiptKey(offer.reference, accepted) }, select: { id: true } })) return null;
      const key = { offerId: offer.id, accepted };
      // Also supports an explicit admin retry of an offer issued before automatic email.
      await db.niceJobsOfferEmail.createMany({ data: key, skipDuplicates: true });
      return key;
    });
    if (target && !await offerDelivery.processOne(target.offerId, target.accepted)) throw new NiceJobsError("Automatic email delivery is pending.");
  }
  async function runCommand(userId: string, raw: unknown, autoJoin = false) {
    const data = input.recruitmentInput.parse(raw), op = data.operation;
    const own = ["REQUEST_RESCHEDULE", "VIEW_OFFER", "ACCEPT_OFFER", "DECLINE_OFFER"].includes(op);
    if (data.content && !["PREPARE_OFFER", "REVISE_OFFER"].includes(op) || (data.answers || data.scores || data.recommendation) && op !== "EVALUATE" || (data.approvalId || data.decision) && op !== "DECIDE" || data.candidateMessage && !["DECIDE", "RELEASE_DECISION"].includes(op)) throw new NiceJobsError("Unexpected recruitment fields");
    if (op === "ISSUE_OFFER" && !data.offerReference) throw new NiceJobsError("Select the reviewed offer version to issue.");
    if (op === "EMAIL_OFFER") {
      if (!data.offerReference) throw new NiceJobsError("Select an issued offer.");
      try { await deliverOffer(userId, data.reference, data.offerReference); }
      catch (error) { if (error instanceof AccessError || error instanceof NiceJobsError) throw error; throw new NiceJobsError("Email delivery pending. Check the sender configuration and retry."); }
      return { reference: data.reference, status: "OFFER", message: "Offer email accepted by the email provider." };
    }
    const result = await client.$transaction(async db => {
      const b = await core.boundary(db, userId, own), a = await core.load(db, b, data.reference, own);
      if (!own && a.candidateId === b.personId) throw new AccessError("Candidates cannot manage their own recruitment");
      if (own && ["ACCEPT_OFFER", "DECLINE_OFFER", "VIEW_OFFER"].includes(op)) {
        if (!data.offerReference) throw new NiceJobsError("Select the exact offer version");
        const o = await getOffer(db, a, data.offerReference);
        if (op === "ACCEPT_OFFER" && o.status === "ACCEPTED" && o.activeKey === a.id && data.acceptTerms && a.status === "OFFER_ACCEPTED" || op === "DECLINE_OFFER" && o.status === "DECLINED" && a.status === "OFFER_DECLINED" && o.declineReason === (data.reason ?? null) || op === "VIEW_OFFER" && o.status === "VIEWED" && a.status === "OFFER" && (!o.expiresAt || o.expiresAt > now())) return { reference: a.reference, status: a.status };
      }
      if (data.revision !== a.revision) throw new NiceJobsError("Application changed. Refresh before retrying.");
      if (!["CANCEL_INTERVIEW", "WITHDRAW_OFFER", "EXPIRE_OFFER"].includes(op)) available(a);
      if (!own && !data.reason) throw new NiceJobsError("A management reason is required");
      let updated: App = a;
      let candidateNotice: string | undefined;
      if (["CREATE_INTERVIEW", "SCHEDULE", "REQUEST_RESCHEDULE", "CANCEL_INTERVIEW", "COMPLETE_INTERVIEW", "NO_SHOW", "EVALUATE"].includes(op)) {
        const c = interviewConfig(a);
        if (!c.enabled) throw new NiceJobsError("This version does not require interviews");
        if (op === "CREATE_INTERVIEW") {
          await permission(b, a, "nicejobs.interview.schedule");
          if (a.status !== "SHORTLISTED" && !(a.status === "MANAGEMENT_REVIEW" && a.reviewNeedsMore)) throw new NiceJobsError("Only shortlisted candidates or explicit further reviews may enter interview");
          if (!data.interviewerIds) throw new NiceJobsError("Choose authorized interviewers");
          const assigned = await panel(db, b, a, data.interviewerIds, c);
          const previous = await db.niceJobsInterview.findFirst({ where: { applicationId: a.id }, orderBy: { number: "desc" }, select: { number: true } });
          const interview = await db.niceJobsInterview.create({ data: { applicationId: a.id, number: (previous?.number ?? 0) + 1, type: c.type, duration: c.duration, createdByUserId: userId, interviewers: { create: assigned } } });
          updated = await advance(db, b, a, op, "INTERVIEW", data.reason, { interviewReference: interview.reference }, { reviewNeedsMore: false, reviewRequestId: null }); candidateNotice = "Interview preparation started";
          for (const person of assigned) await managerNotification(db, b, updated, person.userId, "Interview assigned");
        } else {
          if (a.status !== "INTERVIEW") throw new NiceJobsError("Application is not in interview");
          const i = await getInterview(db, a, data.interviewReference);
          if (op === "REQUEST_RESCHEDULE") {
            if (i.status !== "SCHEDULED" || !data.reason) throw new NiceJobsError("Only a scheduled interview can be rescheduled by request");
            await updateInterview(db, i, data.recordRevision, { status: "RESCHEDULE_REQUESTED" });
            updated = await advance(db, b, a, op, a.status, data.reason, { interviewReference: i.reference }); candidateNotice = "Interview reschedule requested";
            await managerNotification(db, b, updated, i.createdByUserId, "Interview reschedule requested");
          } else if (op === "EVALUATE") {
            await permission(b, a, "nicejobs.interview.read"); await permission(b, a, "nicejobs.interview.evaluate");
            const assignment = i.interviewers.find(p => p.userId === userId && p.personId === b.personId);
            if (!assignment || assignment.evaluation || !["SCHEDULED", "COMPLETED"].includes(i.status) || !i.scheduledAt || i.scheduledAt > now()) throw new AccessError("Evaluation is unavailable to this interviewer");
            const weightedScore = validateEvaluation(c, data);
            await db.niceJobsInterviewEvaluation.create({ data: { interviewId: i.id, userId, answers: JSON.stringify(data.answers ?? {}), scores: JSON.stringify(data.scores ?? {}), weightedScore, notes: data.reason!, recommendation: data.recommendation! } });
            const current = await getInterview(db, a, i.reference);
            updated = await advance(db, b, a, op, current.status === "COMPLETED" && evaluationComplete(current, c) ? "MANAGEMENT_REVIEW" : a.status, "Interview evaluation submitted", { interviewReference: i.reference, submitted: true });
          } else {
            await permission(b, a, "nicejobs.interview.schedule");
            if (!["PENDING", "SCHEDULED", "RESCHEDULE_REQUESTED"].includes(i.status)) throw new NiceJobsError("Interview is no longer actionable");
            if (op === "SCHEDULE") {
              if (!data.scheduledAt || data.scheduledAt <= now()) throw new NiceJobsError("Choose a future interview time");
              await updateInterview(db, i, data.recordRevision, { status: "SCHEDULED", scheduledAt: data.scheduledAt, location: data.location ?? null, instructions: data.instructions ?? null });
              candidateNotice = `Interview ${i.status === "PENDING" ? "scheduled" : "rescheduled"}: ${data.scheduledAt.toISOString()}`;
              updated = await advance(db, b, a, op, a.status, data.reason, { interviewReference: i.reference });
              for (const person of i.interviewers) await managerNotification(db, b, updated, person.userId, "Interview schedule updated");
            } else if (op === "CANCEL_INTERVIEW") {
              await updateInterview(db, i, data.recordRevision, { status: "CANCELLED" }); updated = await advance(db, b, a, op, "SHORTLISTED", data.reason, { interviewReference: i.reference }); candidateNotice = "Interview cancelled";
            } else {
              if (i.status !== "SCHEDULED" || !i.scheduledAt || i.scheduledAt > now()) throw new NiceJobsError("A scheduled interview time must have elapsed");
              await updateInterview(db, i, data.recordRevision, { status: op === "NO_SHOW" ? "NO_SHOW" : "COMPLETED", completedAt: op === "COMPLETE_INTERVIEW" ? now() : null });
              updated = await advance(db, b, a, op, op === "NO_SHOW" ? "SHORTLISTED" : evaluationComplete(i, c) ? "MANAGEMENT_REVIEW" : "INTERVIEW", data.reason, { interviewReference: i.reference }); candidateNotice = op === "NO_SHOW" ? "Interview attendance requires follow-up" : "Interview completed";
            }
          }
        }
      } else if (["START_REVIEW", "MORE_REVIEW", "DECIDE", "RELEASE_DECISION"].includes(op)) {
        await permission(b, a, "nicejobs.management.review");
        if (op === "START_REVIEW") {
          const c = interviewConfig(a);
          if (a.status !== "MANAGEMENT_REVIEW" && !(a.status === "SHORTLISTED" && !c.enabled)) throw new NiceJobsError("Completed interview and evaluations required");
          if (c.enabled) { const i = await getInterview(db, a); if (i.status !== "COMPLETED" || !evaluationComplete(i, c)) throw new NiceJobsError("Interview evidence is incomplete"); }
          if (a.reviewRequestId && !a.reviewNeedsMore) throw new NiceJobsError("A management review already exists");
          const p = await policy(db, a);
          if (a.status !== "MANAGEMENT_REVIEW") updated = await advance(db, b, a, "INTERVIEW_NOT_REQUIRED", "MANAGEMENT_REVIEW", data.reason);
          const r = await operations.createRequest(userId, { organizationId: a.divisionId, resourceType: "NICE_JOBS_RECRUITMENT", resourceId: a.id, title: "Recruitment review " + a.applicationId, controlPointId: p.id, idempotencyKey: `recruitment:${a.reference}:${updated.revision}` }, undefined, db);
          updated = await advance(db, b, updated, op, "MANAGEMENT_REVIEW", data.reason, { requestId: r.id, versionId: a.versionId }, { reviewRequestId: r.id, reviewNeedsMore: false });
          await operations.submitRequest(userId, r.id, db);
        } else {
          if (a.status !== "MANAGEMENT_REVIEW" || !a.reviewRequestId) throw new NiceJobsError("Management review is not pending");
          if (op === "MORE_REVIEW") {
            await operations.cancelRequest(userId, a.reviewRequestId, db);
            updated = await advance(db, b, a, op, a.status, data.reason, { requestId: a.reviewRequestId }, { reviewNeedsMore: true });
          } else {
            if (op === "DECIDE") {
              if (!data.approvalId || !data.decision) throw new NiceJobsError("Select the assigned approval and decision");
              const approval = await db.siaApproval.findFirst({ where: { id: data.approvalId, requestId: a.reviewRequestId }, select: { id: true } });
              if (!approval) throw new AccessError("Approval unavailable");
              await operations.decide(userId, { approvalId: approval.id, decision: data.decision, comment: data.reason }, db);
            }
            const request = await db.operationalRequest.findUniqueOrThrow({ where: { id: a.reviewRequestId } });
            const final = ["APPROVED", "REJECTED"].includes(request.status);
            if (op === "RELEASE_DECISION" && !final) throw new NiceJobsError("Approval chain has not completed");
            if (final) {
              await permission(b, a, request.status === "APPROVED" ? "nicejobs.management.approve" : "nicejobs.management.reject");
              if (request.status === "APPROVED") await approvalValid(db, a);
              updated = await advance(db, b, a, op, request.status, data.reason, { requestId: request.id }, { candidateMessage: data.candidateMessage ?? null, ...(request.status === "REJECTED" && (!config(a)?.application || !("duplicatePolicy" in config(a)!.application!) || (config(a)!.application as { duplicatePolicy?: string }).duplicatePolicy !== "ONE_PER_VERSION") ? { activeKey: null } : {}) }); candidateNotice = request.status === "APPROVED" ? "Management review approved" : "Application not selected";
            } else updated = await advance(db, b, a, op, a.status, data.reason, { requestId: request.id });
          }
        }
      } else {
        if (!own) { await permission(b, a, "nicejobs.offer.read"); await permission(b, a, ["PREPARE_OFFER", "REVISE_OFFER", "READY_OFFER"].includes(op) ? "nicejobs.offer.prepare" : op === "ISSUE_OFFER" ? "nicejobs.offer.issue" : "nicejobs.offer.withdraw"); }
        if (!["APPROVED", "OFFER"].includes(a.status)) throw new NiceJobsError("Approved application required");
        const posted = automaticOfferPolicy(a.area.version);
        const c = posted && (own || ["WITHDRAW_OFFER", "EXPIRE_OFFER"].includes(op))
          ? input.offerConfiguration.parse({ title: a.area.version.title, content: {} })
          : offerConfig(a);
        const partnerMission = a.area.version.engagement === "INDEPENDENT_PARTNER";
        const agreement = opportunityProfile(a.area.version.configuration)?.partnerAgreement;
        if (partnerMission && (c.documentKind !== "PARTNER_AGREEMENT" || agreement?.status !== "CONFIRMED" || !agreement.version || !agreement.evidence || !agreement.text) || !partnerMission && c.documentKind !== "EMPLOYMENT_OFFER") throw new NiceJobsError("The reviewed document type and partner agreement must match this engagement");
        if (["PREPARE_OFFER", "REVISE_OFFER"].includes(op)) {
          await approvalValid(db, a);
          const active = await db.niceJobsOffer.findFirst({ where: { applicationId: a.id, activeKey: a.id } });
          let prior: Prisma.NiceJobsOfferGetPayload<object> | null = null;
          if (op === "REVISE_OFFER") {
            await permission(b, a, "nicejobs.offer.withdraw"); prior = await getOffer(db, a, data.offerReference);
            if (!active || active.id !== prior.id || !["DRAFT", "READY", "ISSUED", "VIEWED"].includes(prior.status) || data.recordRevision !== prior.revision) throw new NiceJobsError("Only the active unaccepted offer can be revised");
            const changed = await db.niceJobsOffer.updateMany({ where: { id: prior.id, revision: prior.revision, status: prior.status }, data: { status: "WITHDRAWN", activeKey: null, revision: { increment: 1 } } });
            if (changed.count !== 1) throw new NiceJobsError("Offer changed");
          } else if (active) throw new NiceJobsError("An active offer already exists");
          const last = await db.niceJobsOffer.findFirst({ where: { applicationId: a.id }, select: { number: true }, orderBy: { number: "desc" } });
          const snapshot = { ...publishedOfferTerms(a, c), ...(prior ? JSON.parse(prior.snapshot) : {}), ...data.content,
            validityDays: c.validityDays, declineReasonRequired: c.declineReasonRequired };
          if (partnerMission) snapshot.terms = agreement!.text!;
          const offer = await db.niceJobsOffer.create({ data: { applicationId: a.id, number: (last?.number ?? 0) + 1, snapshot: JSON.stringify(snapshot), activeKey: a.id, createdByUserId: userId } });
          updated = await advance(db, b, a, op, "APPROVED", data.reason, { offerReference: offer.reference, number: offer.number, ...(prior ? { previousOfferReference: prior.reference, previousStatus: "WITHDRAWN" } : {}) });
        } else {
          const o = await getOffer(db, a, data.offerReference);
          if (o.activeKey !== a.id || data.recordRevision !== o.revision) throw new NiceJobsError("Offer changed or is no longer active");
          const snapshot = JSON.parse(o.snapshot);
          const profile = opportunityProfile(a.area.version.configuration);
          if (snapshot.documentKind !== c.documentKind || partnerMission && (snapshot.documentKind !== "PARTNER_AGREEMENT" || JSON.stringify(snapshot.partnerAgreement) !== JSON.stringify(agreement))) throw new NiceJobsError("The reviewed partner terms have changed; prepare a new document");
          if (profile && ["READY_OFFER", "ISSUE_OFFER", "ACCEPT_OFFER"].includes(op) && (publicationIssues(profile, a.area.version.description, a.area.version.engagement).length || snapshot.company !== profile.legalEmployer.legalName || snapshot.engagement !== a.area.version.engagement || typeof snapshot.compensation !== "string" || !snapshot.compensation.trim())) throw new NiceJobsError("Confirmed legal employer, engagement and disclosed compensation are required before this offer action");
          const patch: Prisma.NiceJobsOfferUpdateManyMutationInput = { revision: { increment: 1 } };
          let stage = a.status;
          if (op === "READY_OFFER") {
            await approvalValid(db, a);
            if (snapshot.termsFormat === 2 && ["expectations", "trainingRequirements", "restLeave", "exitConditions"].some(key => !snapshot[key]?.trim())) throw new NiceJobsError("Record responsibilities, training requirements, rest and leave provisions, and exit conditions before review.");
            if (o.status !== "DRAFT" || !snapshot.terms?.trim()) throw new NiceJobsError("Review configured offer terms before marking ready"); patch.status = "READY";
          } else if (op === "ISSUE_OFFER") {
            await approvalValid(db, a);
            const programme=programmeOfferSummary(a.area.version.configuration,a.versionId);
            const preOffer = await requirePreOffer(db, a.id, a.area.version.configuration);
            if (preOffer) {
              const legalName = profile?.legalEmployer.legalName ?? (await db.companyProfile.findUnique({ where: { organizationId: a.companyId }, select: { legalName: true } }))?.legalName;
              if (!legalName) throw new NiceJobsError("Verified issuing legal employer required");
              patch.snapshot = JSON.stringify({ ...snapshot, ...(programme?{programme}:{}), company: legalName, preOffer, legalEmployer: { organizationId: a.companyId, legalName }, candidateName: a.candidate.displayName });
            }
            if(programme && !preOffer)patch.snapshot=JSON.stringify({...snapshot,programme,candidateName:a.candidate.displayName});
            if (o.status !== "READY") throw new NiceJobsError("Reviewed ready offer required"); patch.status = "ISSUED"; patch.issuedAt = now(); patch.expiresAt = snapshot.validityDays ? new Date(now().getTime() + snapshot.validityDays * 86400000) : null; stage = "OFFER"; candidateNotice = "Offer issued. Review your offer.";
          } else if (["VIEW_OFFER", "ACCEPT_OFFER", "DECLINE_OFFER"].includes(op)) {
            if (a.status !== "OFFER" || !["ISSUED", "VIEWED"].includes(o.status) || o.expiresAt && o.expiresAt <= now()) throw new NiceJobsError("Offer is not active or has expired");
            if (autoJoin && (op !== "ACCEPT_OFFER" || a.creatorUserId !== userId || !a.autoJoinTermsDigest ||
                a.autoJoinTermsDigest !== joinTermsDigest(snapshot) || a.area.version.template.visibility !== "PUBLIC" ||
                !await lockPublishedPosting(db, a.area.version) || (o.expiresAt && o.expiresAt <= now()))) {
              throw new NiceJobsError("Automatic joining requires a current offer matching your agreed terms.");
            }
            if (posted && snapshot.automaticMatch === true) {
              const proof = await db.operationalEvent.findFirst({ where: { reference: matchOfferEvent(o.reference),
                eventType: "nicejobs.offer.auto_issued", status: "SUCCEEDED", entityType: "NiceJobsApplication",
                entityId: a.id, organizationId: a.divisionId, audit: { result: "SUCCESS", actorUserId: null } }, select: { id: true } });
              if (!proof) throw new NiceJobsError("Automatic offer evidence unavailable.");
              if (op === "ACCEPT_OFFER") {
                if (!await lockPublishedPosting(db, a.area.version) || a.area.version.template.visibility !== "PUBLIC" ||
                    !o.expiresAt || o.expiresAt <= now()) throw new NiceJobsError("This offer is no longer available.");
                const person = await db.person.update({ where: { id: a.candidateId }, data: { writeSequence: { increment: 1 } }, select: { metadata: true } });
                const profile = journeyProfile(person.metadata).applicant;
                const role = posted.roles.find(role => role.id === a.postingRoleId);
                const participant = await db.user.findFirst({ where: { id: userId, ...matchedParticipantScope(b.product.division!.id, a.divisionId) }, select: { id: true } });
                if (!participant || !role || !profile || !profileMatchesJob(posted.criteria, profile) ||
                    role.minimumCompletedLevels && await core.completedLevels(db, b) < role.minimumCompletedLevels)
                  throw new NiceJobsError("Your profile must meet the published requirements to accept this offer.");
                if (await db.niceJobsAssignment.findFirst({ where: { profile: { personId: a.candidateId }, status: { not: "ENDED" } }, select: { id: true } }))
                  throw new NiceJobsError("Finish your current assignment before accepting another job.");
                // Accepting a public match can start work in a new division. A prior membership is never reactivated.
                if (data.acceptTerms && a.divisionId !== b.product.division!.id)
                  await db.membership.createMany({ data: { personId: a.candidateId, organizationId: a.divisionId }, skipDuplicates: true });
              }
            } else {
              await approvalValid(db, a);
              if (autoJoin) {
                if (a.eligibilityStatus !== "ELIGIBLE" || a.screeningStatus !== "PASSED") throw new NiceJobsError("Eligibility and screening must be complete to join automatically.");
                const interview = interviewConfig(a);
                if (interview.enabled) {
                  const round = await getInterview(db, a);
                  if (round.status !== "COMPLETED" || !evaluationComplete(round, interview)) throw new NiceJobsError("The required interview is incomplete.");
                }
                await core.requireJourneyEligibility(db, b, a.area.version);
              }
            }
            if (op === "VIEW_OFFER") { patch.status = "VIEWED"; patch.viewedAt = now(); }
            if (op === "ACCEPT_OFFER") {
              if (!data.acceptTerms) throw new NiceJobsError("Read and accept this offer and its applicable policies to continue.");
              requireOfferProgramme(snapshot,programmeOfferSummary(a.area.version.configuration,a.versionId));
              const preOffer = await requirePreOffer(db, a.id, a.area.version.configuration);
              if (preOffer && snapshot.preOffer?.fingerprint !== preOffer.fingerprint) throw new NiceJobsError("Offer policy snapshot mismatch");
              patch.status = "ACCEPTED"; patch.acceptedAt = now(); stage = "OFFER_ACCEPTED"; candidateNotice = snapshot.automaticMatch ? "Offer accepted. Your job assignment is active." : "Offer accepted. Open My Training to see your level’s practical jobs.";
            }
            if (op === "DECLINE_OFFER") { if (snapshot.declineReasonRequired && !data.reason) throw new NiceJobsError("A decline reason is required"); patch.status = "DECLINED"; patch.declinedAt = now(); patch.declineReason = data.reason ?? null; patch.activeKey = null; stage = "OFFER_DECLINED"; candidateNotice = "Offer declined"; }
          } else if (op === "WITHDRAW_OFFER" || op === "EXPIRE_OFFER") {
            if (!["DRAFT", "READY", "ISSUED", "VIEWED"].includes(o.status) || op === "EXPIRE_OFFER" && (!["ISSUED", "VIEWED"].includes(o.status) || !o.expiresAt || o.expiresAt > now())) throw new NiceJobsError("Offer cannot be withdrawn or expired");
            if (snapshot.automaticMatch) stage = "CLOSED";
            patch.status = op === "WITHDRAW_OFFER" ? "WITHDRAWN" : "EXPIRED"; patch.activeKey = null; candidateNotice = op === "WITHDRAW_OFFER" ? "Offer withdrawn" : "Offer validity expired";
          } else throw new NiceJobsError("Unknown offer action");
          const changed = await db.niceJobsOffer.updateMany({ where: { id: o.id, revision: o.revision, status: o.status, activeKey: a.id }, data: patch });
          if (changed.count !== 1) throw new NiceJobsError("Offer changed. Refresh before retrying.");
          if (op === "ISSUE_OFFER" || op === "ACCEPT_OFFER") {
            await db.niceJobsOfferEmail.createMany({ data: { offerId: o.id, accepted: op === "ACCEPT_OFFER" }, skipDuplicates: true });
          }
          if (["ACCEPT_OFFER", "DECLINE_OFFER", "WITHDRAW_OFFER", "EXPIRE_OFFER"].includes(op))
            await db.niceJobsOfferEmail.deleteMany({ where: { offerId: o.id, accepted: false } });
          updated = await advance(db, b, a, op, stage, data.reason, { offerReference: o.reference, number: o.number, status: String(patch.status), ...(op === "ACCEPT_OFFER" ? acceptedOfferEvidence(o) : {}), ...(autoJoin && { autoJoin: true, termsDigest: a.autoJoinTermsDigest }) }, stage === "OFFER_DECLINED" && formConfiguration(config(a)).duplicatePolicy === "ACTIVE_PER_VERSION" ? { activeKey: null } : {});
          if (op === "ACCEPT_OFFER") {
            // Small jobs on the assignment are the participant’s practical training.
            const setup = config(a)?.programmeSetup;
            const { assignment, created } = await provisionOfferAssignment(db, {
              companyId: b.company.id, productId: b.product.id, candidateId: b.personId,
              divisionId: a.divisionId, versionId: a.versionId,
              templateCode: a.area.version.template.code, configuration: a.area.version.configuration,
              applicationId: a.id, managerUserId: setup?.managerUserId ?? null,
              actor: { userId, personId: b.personId }, now: now(),
            });
            if (created) await operationalEvent(db, { actorUserId: userId, actorPersonId: b.personId, organizationId: a.divisionId,
              action: "nicejobs.participant.auto_assignment", entityType: "NiceJobsAssignment", entityId: assignment.id, result: "SUCCESS",
              reference: `nicejobs.participant.assignment:${a.id}`,
              metadata: { applicationId: a.id, offerId: o.id, automatic: true, smallJobs: true } });
          }
          if (["READY_OFFER", "ACCEPT_OFFER", "DECLINE_OFFER"].includes(op)) await managerNotification(db, b, updated, o.createdByUserId, op.replaceAll("_", " "));
        }
      }
      if (candidateNotice) await core.notification(db, b, updated, `${a.applicationId ?? a.area.version.title}: ${candidateNotice}`, "Nice Jobs update");
      return { reference: updated.reference, status: updated.status };
    }, { timeout: 30000 });
    if ((op === "ISSUE_OFFER" || op === "ACCEPT_OFFER") && data.offerReference) {
      const status = op === "ACCEPT_OFFER" ? "Offer accepted" : "Offer issued";
      try { await deliverOffer(userId, result.reference, data.offerReference, op === "ACCEPT_OFFER"); }
      catch { return { ...result, message: status + ". Email delivery is pending. Your PDF is available in your account." }; }
      return { ...result, message: status + ". The email provider accepted the message." };
    }
    return { ...result, message: "Saved" };
  }
  async function detail(userId: string, reference: string, own: boolean, raw: { interviewsAfter?: string; offersAfter?: string; interviewerSearch?: string; interviewersAfter?: string } = {}) {
    z.string().uuid().parse(reference); const q = z.object({ interviewsAfter: z.string().max(200).optional(), offersAfter: z.string().max(200).optional(), interviewerSearch: z.string().trim().max(120).optional(), interviewersAfter: z.string().max(200).optional() }).strict().parse(raw);
    return client.$transaction(async db => {
      const b = await core.boundary(db, userId, own), a = await core.load(db, b, reference, own);
      const scope = { organizationId: a.divisionId };
      const can = async (key: string) => !own && a.candidateId !== b.personId && (await b.ctx.decide(key, scope)).allowed;
      const permissions: Record<string, boolean> = {};
      for (const key of ["nicejobs.interview.read", "nicejobs.interview.schedule", "nicejobs.interview.evaluate", "nicejobs.management.review", "nicejobs.management.approve", "nicejobs.management.reject", "nicejobs.offer.read", "nicejobs.offer.prepare", "nicejobs.offer.issue", "nicejobs.offer.withdraw", "approval.decide"]) permissions[key] = await can(key);
      if (q.interviewsAfter && !own && !permissions["nicejobs.interview.read"] || q.offersAfter && !own && !permissions["nicejobs.offer.read"]) throw new AccessError("History unavailable");
      const interviewScope = { applicationId: a.id, ...(!own && !permissions["nicejobs.management.review"] && !permissions["nicejobs.interview.schedule"] ? { interviewers: { some: { userId, personId: b.personId } } } : {}) };
      const offerScope = { applicationId: a.id, ...(own ? { issuedAt: { not: null } } : {}) };
      const interviewCursor = q.interviewsAfter ? await db.niceJobsInterview.findFirst({ where: { ...interviewScope, id: q.interviewsAfter }, select: { number: true } }) : null;
      const offerCursor = q.offersAfter ? await db.niceJobsOffer.findFirst({ where: { ...offerScope, id: q.offersAfter }, select: { number: true } }) : null;
      if (q.interviewsAfter && !interviewCursor || q.offersAfter && !offerCursor) throw new AccessError("History cursor unavailable");
      const interviews = own || permissions["nicejobs.interview.read"] ? await db.niceJobsInterview.findMany({ where: { ...interviewScope, ...(interviewCursor ? { number: { lt: interviewCursor.number } } : {}) }, include: interviewInclude, orderBy: { number: "desc" }, take: 26 }) : [];
      const offers = own || permissions["nicejobs.offer.read"] ? await db.niceJobsOffer.findMany({ where: { ...offerScope, ...(offerCursor ? { number: { lt: offerCursor.number } } : {}) }, include: { emails: { select: { accepted: true, nextAttemptAt: true } } }, orderBy: { number: "desc" }, take: 26 }) : [];
      const activeOffer=own?await db.niceJobsOffer.findFirst({where:{applicationId:a.id,activeKey:a.id,issuedAt:{not:null}},select:{reference:true,status:true,snapshot:true,acceptedAt:true,issuedAt:true,expiresAt:true}}):null;
      const currentOffer=activeOffer?{...activeOffer,snapshot:JSON.parse(activeOffer.snapshot),expired:!!activeOffer.expiresAt && activeOffer.expiresAt<=now() && activeOffer.status!=="ACCEPTED"}:null;
      const completedInterview=own?!!await db.niceJobsInterview.findFirst({where:{applicationId:a.id,status:"COMPLETED"},select:{id:true}}):false;
      const interviewParsed = input.interviewConfiguration.safeParse(config(a)?.interview), offerParsed = input.offerConfiguration.safeParse(config(a)?.offer);
      const request = !own && permissions["nicejobs.management.review"] && a.reviewRequestId ? await db.operationalRequest.findUnique({ where: { id: a.reviewRequestId }, select: { status: true, approvals: { take: 100, orderBy: [{ stageIndex: "asc" }, { id: "asc" }], select: { id: true, status: true, approverUserId: true, approver: { select: { person: { select: { displayName: true } } } }, stageIndex: true, comment: true, decidedAt: true } } } }) : null;
      const manager = !own && permissions["nicejobs.management.review"];
      let managementConfigured = false;
      if (manager) { try { await policy(db, a); managementConfigured = true; } catch (e) { if (!(e instanceof NiceJobsError)) throw e; } }
      const account = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, emailVerifiedAt: true } });
      const panelRows = permissions["nicejobs.interview.schedule"] ? await db.user.findMany({ where: { status: "ACTIVE", ...(q.interviewersAfter ? { id: { gt: q.interviewersAfter } } : {}), person: { status: "ACTIVE", ...(q.interviewerSearch ? { displayName: { contains: q.interviewerSearch } } : {}), id: { not: a.candidateId }, memberships: { some: { status: "ACTIVE", projectId: null, OR: [{ organizationId: a.divisionId }, { organizationId: b.company.id, scope: "DESCENDANTS" }], roles: { some: { role: { status: "ACTIVE", permissions: { some: { permission: { key: "nicejobs.interview.evaluate" } } } } } } } } } }, select: { id: true, person: { select: { displayName: true } } }, orderBy: { id: "asc" }, take: 26 }) : [];
      const mailReceipts = offers.length ? await db.operationalEvent.findMany({ where: { reference: { in: offers.map(offer => offerReceiptKey(offer.reference, offer.status === "ACCEPTED")) } }, select: { reference: true } }) : [];
      const proposed = own && a.creatorUserId === userId ? await joiningTerms(db, a) : null;
      return { joiningTerms: proposed && { digest: joinTermsDigest(proposed), values: proposed }, autoJoinEnabled: !!a.autoJoinTermsDigest, autoJoinMatches: !!activeOffer && a.autoJoinTermsDigest === joinTermsDigest(JSON.parse(activeOffer.snapshot)), currentOffer, completedInterview, status: a.status, revision: a.revision, timezone: account.timezone, panelOptions: panelRows.slice(0, 25), nextPanel: panelRows.length > 25 ? panelRows[24].id : null, permissions, interviewConfigured: interviewParsed.success, interviewRequired: interviewParsed.success ? interviewParsed.data.enabled : null, offerConfigured: offerParsed.success || !!automaticOfferPolicy(a.area.version), review: own ? null : { status: a.reviewNeedsMore ? "NEEDS_REVIEW" : request?.status === "SUBMITTED" ? "PENDING" : request?.status ?? (managementConfigured ? "NOT_REQUESTED" : "NOT_CONFIGURED"), request, actorUserId: userId }, interviews: interviews.slice(0, 25).map(i => ({ reference: i.reference, number: i.number, type: i.type, status: i.status, revision: i.revision, scheduledAt: i.scheduledAt, duration: i.duration, location: i.location, instructions: i.instructions, completedAt: i.completedAt, ...(own ? {} : { questions: interviewParsed.success && (manager || i.interviewers.some(p => p.userId === userId && p.personId === b.personId)) ? interviewParsed.data.questions : [], assigned: i.interviewers.some(p => p.userId === userId && p.personId === b.personId), evaluations: i.interviewers.filter(p => manager || p.userId === userId && p.personId === b.personId).map(p => ({ userId: p.userId, name: p.user.person?.displayName ?? "Recorded interviewer", submitted: !!p.evaluation, evaluation: p.evaluation ? { answers: JSON.parse(p.evaluation.answers), scores: JSON.parse(p.evaluation.scores), notes: p.evaluation.notes, recommendation: p.evaluation.recommendation, weightedScore: p.evaluation.weightedScore, submittedAt: p.evaluation.submittedAt } : null })) }) })), offers: offers.slice(0, 25).map(o => ({ needsVerifiedEmail: own && !account.emailVerifiedAt, emailPending: o.emails.some(email => email.accepted === (o.status === "ACCEPTED") && email.nextAttemptAt !== null), emailAccepted: mailReceipts.some(receipt => receipt.reference === offerReceiptKey(o.reference, o.status === "ACCEPTED")), reference: o.reference, number: o.number, status: o.status, revision: o.revision, snapshot: JSON.parse(o.snapshot), issuedAt: o.issuedAt, expiresAt: o.expiresAt, acceptedAt: o.acceptedAt, declinedAt: o.declinedAt, expired: !!o.expiresAt && o.expiresAt <= now() && !["ACCEPTED", "DECLINED", "WITHDRAWN"].includes(o.status), active: o.activeKey === a.id })), nextInterviews: interviews.length > 25 ? interviews[24].id : null, nextOffers: offers.length > 25 ? offers[24].id : null };
    });
  }
  async function configurationChoices(userId: string, versionId: string) {
    const { version, capabilities } = await createNiceJobsService(client).detail(userId, versionId);
    if (!capabilities.edit || version.publishedAt || version.status !== "DRAFT") throw new AccessError("Draft configuration unavailable");
    return client.$transaction(async db => {
      const b = await core.boundary(db, userId, false);
      const controls = await db.controlPoint.findMany({ where: { organizationId: { in: version.areas.map(a => a.divisionId).filter(id => b.ctx.organizationIds("control.read").includes(id)) }, status: "ACTIVE", projectId: null, allowSelfApproval: false, requiredPermission: "nicejobs.management.approve", kind: { in: ["APPROVAL", "HUMAN_DECISION"] } }, select: { id: true, name: true, organizationId: true }, orderBy: { id: "asc" }, take: 100 });
      return { divisions: version.areas.map(a => ({ id: a.divisionId, name: a.division.name })), controls };
    });
  }
  async function processAutoJoins() {
    let after = "";
    for (;;) {
      const offers = await client.niceJobsOffer.findMany({ where: { id: { gt: after }, issuedAt: { not: null }, activeKey: { not: null },
        status: { in: ["ISSUED", "VIEWED"] }, OR: [{ expiresAt: null }, { expiresAt: { gt: now() } }],
        application: { status: "OFFER", autoJoinTermsDigest: { not: null } } },
        select: { id: true, reference: true, revision: true, snapshot: true,
          application: { select: { reference: true, revision: true, creatorUserId: true, autoJoinTermsDigest: true } } },
        orderBy: { id: "asc" }, take: 25 });
      for (const offer of offers) {
        after = offer.id;
        const a = offer.application;
        try {
          if (joinTermsDigest(JSON.parse(offer.snapshot)) !== a.autoJoinTermsDigest) continue;
          await runCommand(a.creatorUserId, { operation: "ACCEPT_OFFER", acceptTerms: true, reference: a.reference,
            revision: a.revision, offerReference: offer.reference, recordRevision: offer.revision }, true);
        } catch (error) {
          if (!(error instanceof AccessError || error instanceof NiceJobsError)) console.warn("NiceJobs will retry automatic joining", { offerId: offer.id });
        }
      }
      if (offers.length < 25) return;
    }
  }
  return { mutate: (userId: string, raw: unknown) => runCommand(userId, raw), setAutoJoin, processAutoJoins, detail, configurationChoices };
}
export const recruitmentService = createRecruitmentService();
