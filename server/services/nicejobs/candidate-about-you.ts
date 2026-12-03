import { readTargetCycles, planCalendarMonth, followingCalendarMonth, effectiveTarget, planTimezone } from "./monthly-target-history";
import { sanitizePlainText } from "@server/services/security/plain-text";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { requirePortalAccess } from "@server/services/portals/policy";
import { applicantProfile, earningPreferences, personalPlan } from "./journey-profile";
import { NiceJobsError } from "./input";

function submittedText(field: z.ZodString) {
  return field.transform(sanitizePlainText).pipe(field);
}

const submittedProfile = applicantProfile.extend({
  education: submittedText(applicantProfile.shape.education),
  location: submittedText(applicantProfile.shape.location),
  experience: submittedText(applicantProfile.shape.experience)
});
const submittedPreferences = earningPreferences.extend({
  reason: submittedText(earningPreferences.shape.reason)
});

export const aboutYouOptions = ["STUDENT", "LOOKING_FOR_WORK", "CURRENTLY_EMPLOYED", "HOMEMAKER", "SELF_EMPLOYED", "OTHER"] as const;
export const aboutYouInput = z.enum(aboutYouOptions);
export type AboutYou = z.infer<typeof aboutYouInput>;
export const monthlyEarningTargetInput = z.preprocess(value => {
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return value;
}, z.number().int().min(1).max(Number.MAX_SAFE_INTEGER));

function metadataObject(raw: string | null): Record<string, unknown> | null {
  try {
    const value = JSON.parse(raw ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

function onboardingObject(metadata: Record<string, unknown>) {
  const value = metadata.niceJobsOnboarding;
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function needsWelcomeIntroduction(metadata: Record<string, unknown>, aboutYou: AboutYou | null) {
  return metadata.identitySource === "SELF_REGISTRATION" && !aboutYou &&
    !onboardingObject(metadata).welcomeIntroductionAcknowledgedAt;
}

function hasCompletedEcosystem(metadata: Record<string, unknown>) {
  const value = onboardingObject(metadata).opportunityEcosystemCompletedAt;
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function readAboutYouMetadata(raw: string | null): AboutYou | null {
  if (!raw) return null;
  try {
    const metadata = JSON.parse(raw);
    return aboutYouInput.safeParse(metadata?.niceJobsAboutYou).data ?? null;
  } catch { return null; }
}

// The authorization reads and the audited write share a snapshot.
const profileTransactionOptions = { timeout: 30_000, maxWait: 5_000 };

function writeProfileAudit(db: Prisma.TransactionClient, actorUserId: string, personId: string, organizationId: string, action: string, fields: string[]) {
  // These references were already checked in this transaction.
  return db.auditEvent.create({ data: {
    actorUserId, actorPersonId: personId, organizationId, action,
    entityType: "Person", entityId: personId, result: "SUCCESS", metadata: JSON.stringify({ fields })
  } });
}

export function createCandidateAboutYou(client: PrismaClient = prisma, now = () => new Date()) {
  async function read(userId: string) {
    return client.$transaction(async db => {
      await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      return readAboutYouMetadata(user.person.metadata);
    }, profileTransactionOptions);
  }
  async function save(userId: string, raw: unknown, answers?: unknown) {
    const profile = answers === undefined ? null : submittedProfile.parse(answers);
    const aboutYou = aboutYouInput.parse(raw);
    const persist = () => client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, personId: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || !user.personId || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const metadata = metadataObject(user.person.metadata);
      if (!metadata) throw new NiceJobsError("Your profile could not be updated. Please try again later.");
      if (metadata.niceJobsAboutYou === aboutYou && (!profile || JSON.stringify(profile) === JSON.stringify(metadata.niceJobsApplicant))) return aboutYou;
      const updated = await db.person.updateMany({ where: { id: user.personId, metadata: user.person.metadata }, data: { metadata: JSON.stringify({ ...metadata, niceJobsAboutYou: aboutYou, ...(profile ? { niceJobsApplicant: profile, niceJobsApplicationConsentAt: now().toISOString() } : {}) }) } });
      if (updated.count !== 1) throw new NiceJobsError("Your profile changed. Reload and try again.");
      await writeProfileAudit(db, userId, user.personId, scope.divisionId, "nicejobs.profile.about_you.updated", ["niceJobsAboutYou", ...(profile ? ["niceJobsApplicant", "niceJobsApplicationConsentAt"] : [])]);
      return aboutYou;
    }, profileTransactionOptions);
    try {
      return await persist();
    } catch (error) {
      // Re-read after a write conflict before merging.
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2034") throw error;
      return persist();
    }
  }
  async function readOnboardingProgress(userId: string) {
    return client.$transaction(async db => {
      await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const aboutYou = readAboutYouMetadata(user.person.metadata);
      const introductionPending = needsWelcomeIntroduction(metadataObject(user.person.metadata) ?? {}, aboutYou);
      let ecosystemCompletedAt: string | null = null;
      let monthlyTargetCompletedAt: string | null = null;
      let initialEarningPlanCompletedAt: string | null = null;
      try {
        const metadata = JSON.parse(user.person.metadata ?? "{}");
        const value = metadata?.niceJobsOnboarding?.opportunityEcosystemCompletedAt;
        if (typeof value === "string" && Number.isFinite(Date.parse(value))) ecosystemCompletedAt = value;
        const targetCompleted = metadata?.niceJobsOnboarding?.monthlyEarningTargetCompletedAt;
        if (typeof targetCompleted === "string" && Number.isFinite(Date.parse(targetCompleted))) monthlyTargetCompletedAt = targetCompleted;
        const planCompleted = metadata?.niceJobsOnboarding?.initialEarningPlanCompletedAt;
        if (typeof planCompleted === "string" && Number.isFinite(Date.parse(planCompleted))) initialEarningPlanCompletedAt = planCompleted;
      } catch { /* Invalid profile metadata is treated as incomplete. */ }
      return { aboutYou, introductionPending, ecosystemCompletedAt, monthlyTargetCompletedAt, initialEarningPlanCompletedAt };
    }, profileTransactionOptions);
  }
  async function acknowledgeWelcomeIntroduction(userId: string) {
    return client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { person: { select: { id: true, status: true, metadata: true } } } });
      if (user?.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const person = user.person;
      const metadata = metadataObject(person.metadata);
      if (!metadata) throw new NiceJobsError("Could not read your onboarding progress.");
      if (!needsWelcomeIntroduction(metadata, readAboutYouMetadata(person.metadata))) return;
      const onboarding = { ...onboardingObject(metadata), welcomeIntroductionAcknowledgedAt: now().toISOString() };
      const updated = await db.person.updateMany({ where: { id: person.id, metadata: person.metadata },
        data: { metadata: JSON.stringify({ ...metadata, niceJobsOnboarding: onboarding }) } });
      if (!updated.count) throw new NiceJobsError("Your profile changed. Please try again.");
      await writeProfileAudit(db, userId, person.id, scope.divisionId, "nicejobs.onboarding.introduction.acknowledged", ["niceJobsOnboarding.welcomeIntroductionAcknowledgedAt"]);
    }, profileTransactionOptions);
  }
  async function completeOpportunityEcosystem(userId: string) {
    return client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, personId: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || !user.personId || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const aboutYou = readAboutYouMetadata(user.person.metadata);
      if (!aboutYou) throw new AccessError("Complete the profile question first");
      let metadata: Record<string, unknown>;
      try { metadata = JSON.parse(user.person.metadata ?? "{}"); }
      catch { throw new NiceJobsError("Your onboarding progress could not be saved. Please try again."); }
      if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") throw new NiceJobsError("Your onboarding progress could not be saved. Please try again.");
      const progress = metadata.niceJobsOnboarding && typeof metadata.niceJobsOnboarding === "object" && !Array.isArray(metadata.niceJobsOnboarding) ? metadata.niceJobsOnboarding as Record<string, unknown> : {};
      const previous = progress.opportunityEcosystemCompletedAt;
      if (typeof previous === "string" && Number.isFinite(Date.parse(previous))) return previous;
      const completedAt = now().toISOString();
      const updated = await db.person.updateMany({ where: { id: user.personId, metadata: user.person.metadata }, data: { metadata: JSON.stringify({ ...metadata, niceJobsOnboarding: { ...progress, opportunityEcosystemCompletedAt: completedAt } }) } });
      if (updated.count !== 1) throw new NiceJobsError("Your profile changed. Reload and try again.");
      await writeProfileAudit(db, userId, user.personId, scope.divisionId, "nicejobs.onboarding.opportunity_ecosystem.completed", ["niceJobsOnboarding.opportunityEcosystemCompletedAt"]);
      return completedAt;
    }, profileTransactionOptions);
  }
  async function readMonthlyEarningTarget(userId: string) {
    return client.$transaction(async db => {
      await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const metadata = metadataObject(user.person.metadata);
      return metadata ? monthlyEarningTargetInput.safeParse(effectiveTarget(metadata,now())).data ?? null : null;
    }, profileTransactionOptions);
  }
  async function saveMonthlyEarningTarget(userId: string, raw: unknown, completeOnboarding = false, input?: unknown, requestedMonth?:string) {
    const preferences = input === undefined ? null : submittedPreferences.parse(input);
    const target = monthlyEarningTargetInput.parse(raw);
    return client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, timezone:true, personId: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || !user.personId || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const metadata = metadataObject(user.person.metadata);
      if (!metadata) throw new NiceJobsError("Your profile could not be updated. Please try again later.");
      const onboarding = onboardingObject(metadata);
      if (completeOnboarding && (!readAboutYouMetadata(user.person.metadata) || !hasCompletedEcosystem(metadata))) throw new AccessError("Complete the earlier Nice Jobs onboarding steps first");
      const completedAt = completeOnboarding && !(typeof onboarding.monthlyEarningTargetCompletedAt === "string" && Number.isFinite(Date.parse(onboarding.monthlyEarningTargetCompletedAt)))
        ? now().toISOString()
        : onboarding.monthlyEarningTargetCompletedAt;
      const timezone = planTimezone(metadata, user.timezone ?? "UTC");
      const month = planCalendarMonth(now(),timezone);
      const targetMonth = requestedMonth ?? month;
      if (targetMonth!==month && (completeOnboarding || targetMonth!==followingCalendarMonth(month))) throw new NiceJobsError("Choose the current or immediately following planning month.");
      const history = readTargetCycles(metadata.niceJobsEarningTargetHistory);
      if (!history.length && targetMonth!==month) {
        const previous = monthlyEarningTargetInput.safeParse(metadata.niceJobsMonthlyEarningTarget);
        if (previous.success) history.push({month,target:previous.data});
      }
      const nextMetadata = {
        ...metadata,
        ...(targetMonth===month ? {niceJobsMonthlyEarningTarget: target} : {}),
        niceJobsPlanTimezone:timezone,
        niceJobsEarningTargetHistory:[...history.filter(c=>c.month!==targetMonth),{month:targetMonth,target}].sort((a,b)=>a.month.localeCompare(b.month)),
        ...(preferences ? { niceJobsEarningPreferences: preferences } : {}),
        ...(completeOnboarding ? { niceJobsOnboarding: { ...onboarding, monthlyEarningTargetCompletedAt: completedAt } } : {})
      };
      const updated = await db.person.updateMany({ where: { id: user.personId, metadata: user.person.metadata }, data: { metadata: JSON.stringify(nextMetadata) } });
      if (updated.count !== 1) throw new NiceJobsError("Your profile changed. Reload and try again.");
      await writeProfileAudit(db, userId, user.personId, scope.divisionId, completeOnboarding ? "nicejobs.onboarding.monthly_earning_target.completed" : "nicejobs.profile.monthly_earning_target.updated", ["niceJobsMonthlyEarningTarget", ...(completeOnboarding ? ["niceJobsOnboarding.monthlyEarningTargetCompletedAt"] : [])]);
      return target;
    }, profileTransactionOptions);
  }
  async function completeInitialEarningPlan(userId: string) {
    return client.$transaction(async db => {
      const scope = await requirePortalAccess(db, userId, "jobs");
      const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, personId: true, person: { select: { status: true, metadata: true } } } });
      if (user?.status !== "ACTIVE" || !user.personId || user.person?.status !== "ACTIVE") throw new AccessError("Account unavailable");
      const metadata = metadataObject(user.person.metadata);
      if (!metadata) throw new NiceJobsError("Your onboarding progress could not be saved. Please try again.");
      const onboarding = onboardingObject(metadata);
      const target = monthlyEarningTargetInput.safeParse(effectiveTarget(metadata,now()));
      const preferences = earningPreferences.safeParse(metadata.niceJobsEarningPreferences);
      if (!preferences.success) throw new AccessError("Save your reason and available time first");
      if (!readAboutYouMetadata(user.person.metadata) || !hasCompletedEcosystem(metadata) || !target.success || !onboarding.monthlyEarningTargetCompletedAt || !Number.isFinite(Date.parse(String(onboarding.monthlyEarningTargetCompletedAt)))) throw new AccessError("Complete the earlier Nice Jobs onboarding steps first");
      const previous = personalPlan.safeParse(metadata.niceJobsPersonalPlan).data;
      const { reason, minutes } = preferences.data;
      if (previous && previous.target === target.data && previous.minutes === minutes && previous.reason === reason) return previous.confirmedAt;
      const completedAt = now().toISOString();
      const recorded = {version:1, target:target.data, reason, minutes, confirmedAt:completedAt};
      const updated = await db.person.updateMany({ where: { id: user.personId, metadata: user.person.metadata }, data: { metadata: JSON.stringify({
        ...metadata, niceJobsPersonalPlan:recorded,
        niceJobsOnboarding: { ...onboarding, initialEarningPlanCompletedAt: onboarding.initialEarningPlanCompletedAt ?? completedAt }
      }) } });
      if (updated.count !== 1) throw new NiceJobsError("Your profile changed. Reload and try again.");
      await writeProfileAudit(db, userId, user.personId, scope.divisionId, "nicejobs.onboarding.initial_earning_plan.completed", ["niceJobsPersonalPlan","niceJobsOnboarding.initialEarningPlanCompletedAt"]);
      return completedAt;
    }, profileTransactionOptions);
  }
  return { read, save, readOnboardingProgress, acknowledgeWelcomeIntroduction, completeOpportunityEcosystem, readMonthlyEarningTarget, saveMonthlyEarningTarget, completeInitialEarningPlan };
}
export const candidateAboutYou = createCandidateAboutYou();
