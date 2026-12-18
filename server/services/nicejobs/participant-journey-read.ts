import type { journeyProfile } from "./journey-profile";
import { READ_BUDGET, QueryBudgetError } from "@server/services/domain/query-bounds";
import { applicationService } from "./applications";
import { onboardingService } from "./onboarding";
import { dashboardRead } from "./participant-dashboard";
import { buildParticipantLevels } from "./participant-levels";
import { readParticipantAssignments } from "./participant-assignments";
import { defaultLevelJobs, futureChapters } from "./future-chapters";
import { journeyJobKey } from "@client/lib/journey-job-placement";

async function readPages<T extends { records: unknown[]; nextCursor: string | null }>(read: (after?: string) => Promise<T>) {
  const first = await read();
  let cursor = first.nextCursor;
  while (cursor) {
    const page = await read(cursor);
    if (first.records.length + page.records.length > READ_BUDGET) throw new QueryBudgetError();
    first.records.push(...page.records);
    cursor = page.nextCursor;
  }
  return {...first, nextCursor:null};
}

function readPublishedParticipantJobs(userId: string, includeFilledRoles = false) {
  return readPages(after => applicationService.opportunities(userId, { limit: 100, after }, includeFilledRoles));
}

type PublishedJob = Awaited<ReturnType<typeof readPublishedParticipantJobs>>["records"][number];
export type MissionOpening = { versionId: string; title: string; company: string; division?: string; publishedAt?: Date | null;
  location?: string; slots?: number; role?: NonNullable<PublishedJob["roles"]>[number] };

function newestFirst(jobs: PublishedJob[]) {
  return [...jobs].sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) || b.id.localeCompare(a.id));
}

function postingCard(job: PublishedJob): MissionOpening {
  return { versionId: job.id, title: job.title, company: job.disclosure?.posting?.companyName || job.company,
    division: job.areas?.map(area => area.division.name).join(" · "), publishedAt: job.publishedAt,
    location: job.disclosure?.location === "Pending confirmation" ? undefined : job.disclosure?.location ?? undefined,
    slots: job.roles?.reduce((total, role) => total + role.remaining, 0) };
}

export function latestJobPostings(jobs: PublishedJob[]) {
  return newestFirst(jobs.filter(job => !job.roles || job.roles.some(role => role.remaining > 0)))
    .slice(0, 3).map(job => ({ ...postingCard(job), role: job.roles?.length === 1 ? job.roles[0] : undefined }));
}

export function missionJobOpenings(jobs: PublishedJob[], levelJobs = defaultLevelJobs): MissionOpening[] {
  const onJourney = new Set(levelJobs);
  return newestFirst(jobs).flatMap<MissionOpening>(job => {
    const posting = postingCard(job);
    if (!job.roles) return onJourney.has(job.code) ? [] : [posting];
    // Older maps stored only a posting code. Its first role occupies the level.
    return job.roles.filter((role, index) => role.remaining > 0 && !(index === 0 && onJourney.has(job.code)) && !onJourney.has(journeyJobKey(job.code, role.id)))
      .map(role => ({ ...posting, title: role.title, slots: role.remaining, role }));
  });
}

export async function readMissionJobs(userId: string) {
  const [jobs, journey] = await Promise.all([readPublishedParticipantJobs(userId), futureChapters.read(userId)]);
  return missionJobOpenings(jobs.records, journey.levelJobs);
}

export function readParticipantEnrollments(userId:string) {
  return readPages(after => onboardingService.list(userId,true,{limit:100,after}));
}

export async function readTrainingMissions(userId:string, reference:string) {
  const first = await onboardingService.detail(userId,reference,true);
  const activities = new Map(first.progress.map(activity=>[activity.id,activity]));
  let after=first.nextCursor;
  while(after) {
    const page=await onboardingService.detail(userId,reference,true,after);
    for(const activity of page.progress) activities.set(activity.id,activity);
    if (activities.size>READ_BUDGET) throw new QueryBudgetError();
    after=page.nextCursor;
  }
  return {reference:first.reference,title:first.title,progress:[...activities.values()]};
}

export async function readParticipantJourney(userId:string, profile:ReturnType<typeof journeyProfile>, target:boolean, canLearn:boolean|undefined, previews = true, selectedAssignmentId?: string, jobsOnly = false) {
  const [published, applications, learning, teasers, assignments] = await Promise.all([
    dashboardRead<Awaited<ReturnType<typeof readPublishedParticipantJobs>> &
      Partial<Pick<Awaited<ReturnType<typeof applicationService.levelCatalog>>, "studies" | "eligibility" | "placements">>>(
      () => jobsOnly ? applicationService.levelCatalog(userId) : readPublishedParticipantJobs(userId, true)),
    dashboardRead(() => readPages(after => applicationService.list(userId,true,{limit:100,after})), "workspace_applications"),
    canLearn === false ? {status:"UNAUTHORIZED" as const,data:null} : dashboardRead(() => readParticipantEnrollments(userId), "workspace_training"),
    previews ? dashboardRead(() => futureChapters.read(userId)) : null,
    dashboardRead(() => readParticipantAssignments(userId)),
  ]);
  const jobs = published.data?.records ?? [];
  const checks = jobsOnly ? [] : await Promise.all(jobs.filter(job => job.disclosure?.journey?.prerequisite).map(async job =>
    [job.id, await dashboardRead(() => applicationService.levelEligibility(userId, job.id))] as const));
  const levels = buildParticipantLevels({profile:!!profile.applicant,target:target && !!profile.preferences,orientation:{ecosystem:!!profile.ecosystemComplete,plan:!!(profile.initialPlanComplete || profile.plan)},jobs,applications:applications.data?.records ?? [],training:learning.data?.records ?? [],assignments:assignments.data ?? [],selectedAssignmentId, jobsOnly,
    studies: published.data?.studies, levelJobs:published.data?.placements ?? teasers?.data?.levelJobs,welcome:teasers?.data?.welcome,future:teasers?.data?.chapters,eligibility:published.data?.eligibility ?? new Map(checks.map(([id,result]) => [id,result.data]))});
  const active = [...levels].reverse().find(level => level.status === "Active") ?? levels.find(level => level.status === "Available")
    ?? [...levels].reverse().find(level => level.status === "Completed") ?? levels[0];
  const error = published.status === "UNAVAILABLE" || applications.status === "UNAVAILABLE" || learning.status === "UNAVAILABLE"
    || teasers?.status === "UNAVAILABLE" || assignments.status === "UNAVAILABLE" || checks.some(([,result]) => result.status === "UNAVAILABLE");
  return {levels,active,error,published,applications,learning,assignments:assignments.data ?? []};
}
