import type { Prisma } from "@prisma/client";
import { accountPreferences } from "@server/services/account/preferences";
import { QueryBudgetError, READ_BUDGET } from "@server/services/domain/query-bounds";
import { defaultLevelJobs, readJourneyPublication } from "./journey-publication";
import { participantAssignmentsIn } from "./participant-assignments";
import { readLevelEligibility } from "./level-eligibility";
import { opportunityProfile, type OpportunityConfiguration } from "./opportunity-configuration";
import { resolveJourneyChapters, welcomeProgress } from "./journey-chapter-progress";

type Scope = { userId: string; personId: string; companyId: string; productId: string;
  trainingAccess: () => Promise<{ allowed: boolean }> };
type Job = { id: string; code: string; title: string; disclosure: { journey?: OpportunityConfiguration["journey"] } | null };

export async function readCompletedPostingLevels(db: Prisma.TransactionClient, scope: Scope,
  publishedJobs: (codes: string[]) => Promise<Job[]>): Promise<number> {
  const [settings, account, assignments] = await Promise.all([
    db.niceJobsPortalSetting.findFirst({ where: { id: "nice-jobs", companyId: scope.companyId }, select: { futureChapters: true } }),
    accountPreferences.account(scope.userId, db),
    participantAssignmentsIn(db, scope.userId),
  ]);
  const { levelJobs } = readJourneyPublication(settings?.futureChapters);
  const codes = [...new Set((levelJobs ?? defaultLevelJobs).flatMap(key => key ? [key.split("/")[0]] : []))];
  const profile = account.journey;
  const welcome = !levelJobs?.[0] && welcomeProgress(!!profile.applicant, !!(account.target && profile.preferences),
    !!profile.ecosystemComplete, !!(profile.initialPlanComplete || profile.plan)) === 100 ? 1 : 0;
  if (!codes.length) return welcome;
  const rows = await db.niceJobsApplication.findMany({
    where: { candidateId: scope.personId, companyId: scope.companyId, status: { notIn: ["WITHDRAWN", "REJECTED", "CLOSED", "OFFER_DECLINED"] },
      area: { division: { parentId: scope.companyId, status: "ACTIVE" },
        version: { template: { companyId: scope.companyId, productId: scope.productId, code: { in: codes } } } } },
    select: { id: true, postingRoleId: true, versionId: true, reference: true, status: true, updatedAt: true,
      area: { select: { version: { select: { title: true, configuration: true, template: { select: { code: true } } } } } },
      onboarding: { select: { status: true, readinessStatus: true, plan: { select: { versionId: true } },
        offer: { select: { applicationId: true, status: true, acceptedAt: true } } } } },
    orderBy: { id: "asc" }, take: READ_BUDGET + 1,
  });
  if (rows.length > READ_BUDGET) throw new QueryBudgetError();
  if (!assignments.some(row => codes.includes(row.templateCode)) && !rows.some(row => row.status === "OFFER_ACCEPTED")) return welcome;
  const applications = rows.map(({ area: { version }, ...row }) => ({ ...row, code: version.template.code,
    title: version.title, disclosure: opportunityProfile(version.configuration) }));
  const canReadTraining = rows.some(row => row.onboarding) && (await scope.trainingAccess()).allowed;
  const training = canReadTraining ? rows.flatMap(({ onboarding, id, status, reference, versionId }) =>
    onboarding && status === "OFFER_ACCEPTED" && onboarding.plan.versionId === versionId &&
    onboarding.offer.applicationId === id && onboarding.offer.status === "ACCEPTED" && onboarding.offer.acceptedAt
      ? [{ reference, status: onboarding.status, readinessStatus: onboarding.readinessStatus }] : []) : [];
  const jobs = await publishedJobs(codes);
  const eligibility = new Map(await Promise.all(jobs.flatMap(job => {
    const rule = job.disclosure?.journey?.prerequisite;
    return rule ? [readLevelEligibility(db, scope, rule).then(access => [job.id, access] as const)] : [];
  })));
  const chapters = resolveJourneyChapters({ applications, jobs, assignments, levelJobs, training, eligibility });
  return welcome + chapters.filter(chapter => chapter.finished).length;
}
