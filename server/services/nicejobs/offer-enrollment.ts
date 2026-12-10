import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { configuration, NiceJobsError } from "./input";
import { configuredTrainingPlan } from "./training-programme";
import { curriculumIssues } from "./curriculum";
import { orderedTrainingItems } from "./training-items";

type EnrollableApplication = {
  id: string;
  versionId: string;
  area: { version: { configuration: string | null } };
};

async function reviewer(db: Prisma.TransactionClient, userId: string | null | undefined) {
  if (!userId) return null;
  const account = await db.user.findFirst({ where: { id: userId, status: "ACTIVE", person: { status: "ACTIVE" } }, select: { personId: true } });
  return account?.personId ? { userId, personId: account.personId } : null;
}

// Creates the accepted programme's training enrollment exactly once. Called inside the
// acceptance transaction, or from the self-service repair command for older acceptances.
export async function ensureOfferEnrollment(db: Prisma.TransactionClient, application: EnrollableApplication, offer: { id: string }) {
  const existing = await db.niceJobsOnboarding.findUnique({ where: { applicationId: application.id } });
  if (existing) return { enrollment: existing, created: false };
  const plan = configuredTrainingPlan(application.area.version.configuration);
  if (plan.ojt?.curriculum && curriculumIssues(plan.ojt).length) throw new NiceJobsError("The pinned training curriculum is incomplete");
  const snapshot = JSON.stringify(plan), digest = createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  const shared = await db.niceJobsTrainingPlan.upsert({ where: { versionId: application.versionId }, create: { versionId: application.versionId, configuration: snapshot, fingerprint: digest }, update: {} });
  if (shared.fingerprint !== digest || shared.configuration !== snapshot) throw new NiceJobsError("Pinned training configuration changed unexpectedly");
  const parsed = application.area.version.configuration ? configuration.safeParse(JSON.parse(application.area.version.configuration)) : null;
  const setup = parsed?.success ? parsed.data.programmeSetup : null;
  const [ojt, readiness] = await Promise.all([reviewer(db, setup?.ojtReviewerUserId), reviewer(db, setup?.readinessReviewerUserId)]);
  const enrollment = await db.niceJobsOnboarding.create({ data: {
    applicationId: application.id, offerId: offer.id, planId: shared.id,
    ...(ojt ? { reviewerUserId: ojt.userId, reviewerPersonId: ojt.personId } : {}),
    ...(readiness ? { readinessReviewerUserId: readiness.userId, readinessReviewerPersonId: readiness.personId } : {}),
  } });
  const lessons = orderedTrainingItems(plan, "ORIENTATION");
  if (lessons.length) await db.niceJobsTrainingProgress.createMany({ data: lessons.map(lesson => ({ onboardingId: enrollment.id, phase: "ORIENTATION", key: lesson.key })) });
  return { enrollment, created: true };
}
