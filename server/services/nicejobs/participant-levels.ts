import { initialJourneyJobs, journeyJobKey } from "@client/lib/journey-job-placement";
import type { LevelStudy, LessonSummary } from "./lesson-progress";
import type { ParticipantAssignment } from "./participant-assignments";
import { defaultWelcome, defaultChapters, type FutureChapters } from "./journey-publication";
import type { applicationService } from "./applications";
import type { onboardingService } from "./onboarding";
import type { LevelEligibility } from "./level-eligibility";
import { catalogJobKeys, resolveJourneyChapters, welcomeProgress } from "./journey-chapter-progress";
import { canStudyRole, hasAvailableRole } from "@client/lib/job-level-requirement";

type Application = Awaited<ReturnType<typeof applicationService.list>>["records"][number];
type Job = Awaited<ReturnType<typeof applicationService.opportunities>>["records"][number];
type Training = Awaited<ReturnType<typeof onboardingService.list>>["records"][number];

export type ParticipantLevelAssignment = { id: string; total: number; completed: number };

export type ParticipantLevel = {
  id: string; name: string; role: string; status: "Completed" | "Active" | "Available" | "Locked" | "Coming soon";
  jobKey?: string; legacyId?: string; postingRoleId?: string; code?: string; job?: Job; application?: Application; training?: Training; assignment?: ParticipantLevelAssignment; access?: LevelEligibility | null;
  progress?: number; description: string; learning?: LessonSummary; blockedBy?: string;
};

export function buildParticipantLevels({ profile, target, orientation, jobs, applications, training, assignments = [], selectedAssignmentId, eligibility, welcome = defaultWelcome, future = defaultChapters, levelJobs, studies, jobsOnly = false }: {
  profile: boolean; target: boolean; orientation: {ecosystem:boolean; plan:boolean}; jobs: Job[]; applications: Application[]; training: Training[];
  assignments?: (Pick<ParticipantAssignment, "id" | "versionId" | "templateCode" | "total" | "completed"> & {applicationId?: string | null})[];
  selectedAssignmentId?: string; jobsOnly?: boolean; welcome?: typeof defaultWelcome; future?: FutureChapters; levelJobs?: (string | null)[];
  studies?: ReadonlyMap<string, LevelStudy>;
  eligibility: ReadonlyMap<string, LevelEligibility | null>;
}): ParticipantLevel[] {
  const orientationProgress = welcomeProgress(profile, target, orientation.ecosystem, orientation.plan);
  const levels: ParticipantLevel[] = jobsOnly ? [] : [{
    id: "level-1", name: welcome.title, role: "Participant", status: orientationProgress === 100 ? "Completed" : "Active",
    progress: orientationProgress,
    description: welcome.description
  }];
  const savedJobs = levelJobs ?? initialJourneyJobs;
  if (jobsOnly) {
    // Keep past work accessible without turning an old hiring record into a new level.
    const enrolled = new Set(training.filter(row => row.status !== "CANCELLED").map(row => row.reference));
    const pastWork = applications.filter(row => row.status === "OFFER_ACCEPTED" || enrolled.has(row.reference));
    levelJobs = catalogJobKeys(jobs, pastWork, savedJobs);
  }
  const chapters = resolveJourneyChapters({ jobs, applications, training, assignments, selectedAssignmentId, eligibility, levelJobs, exactRoles: jobsOnly });
  for (const { template, application, job, enrollment, definition, assignment, access, downstream, downstreamAccess, assigned, finished } of chapters) {
    const workProgress = assignment?.total ? Math.round(100 * assignment.completed / assignment.total) : undefined;
    const chapterJob = job && template.roleId ? { ...job, title: template.name, roles: job.roles?.filter(role => role.id === template.roleId) } : job;
    const roleAvailable = jobsOnly && chapterJob?.roles ? chapterJob.roles.some(canStudyRole) : hasAvailableRole(chapterJob?.roles);
    const available = !!chapterJob && roleAvailable && (!definition?.prerequisite || access?.eligible === true);
    const admissionGoal = downstream?.definition?.prerequisite?.verifiedAdmissions ?? 0;
    // Readiness is an independent approval after the required learning activities.
    const required = enrollment ? enrollment.orientation.required + enrollment.ojt.required + 1 + admissionGoal : 0;
    const done = enrollment ? enrollment.orientation.completed + enrollment.ojt.completed
      + Number(enrollment.readinessStatus === "READY") + Math.min(admissionGoal, downstreamAccess?.verified ?? 0) : 0;
    const trainingProgress = required && (!admissionGoal || downstreamAccess) ? Math.round(100 * done / required) : undefined;
    const progress = assignment?.total || !enrollment ? workProgress : trainingProgress;
    const number = levelJobs ? template.order + 1 : levels.length + 1;
    const key = journeyJobKey(template.code, template.roleId);
    const study = jobsOnly ? studies?.get(key) : undefined;
    const learning = study?.learning.total ? study.learning : undefined;
    const locked = !!study?.blockedBy || (!available && !assigned && !assignment);
    const previous = savedJobs.findIndex(saved => saved === key || saved === template.code && (!template.roleId || job?.roles?.[0]?.id === template.roleId));
    levels[number - 1] = {
      ...(jobsOnly && { jobKey: key, legacyId: previous >= 0 ? "level-" + (previous + 1) : undefined }),
      id: "level-" + number, code: template.code, postingRoleId: template.roleId, name: jobsOnly ? chapterJob?.title ?? application?.title ?? template.name : template.roleId ? template.name : definition?.title ?? template.name,
      role: chapterJob?.title ?? application?.title ?? template.role, job: chapterJob, application, training: enrollment,
      assignment: assignment ? { id: assignment.id, total: assignment.total, completed: assignment.completed } : undefined,
      access,
      learning, blockedBy: study?.blockedBy,
      status: study?.blockedBy ? "Locked" : learning ? locked ? "Locked" : learning.complete ? "Completed"
        : learning.started || learning.startedAt || learning.expired || assignment || assigned ? "Active" : "Available"
        : finished ? "Completed" : assigned || assignment ? "Active" : available ? "Available" : "Locked",
      progress: learning ? locked ? undefined : learning.percent : finished ? 100 : progress,
      description: job?.description || (jobsOnly ? "Open this level to review the job details and lessons."
        : assigned ? "Open this level to work on your assigned small jobs." : application ? "Review your application and its next step for this opportunity." : "Published details for this opportunity will appear here.")
    };
  }
  if (jobsOnly) return levels;
  for (const number of [2, 3, 4, 5]) {
    const preview = future[number - 4];
    levels[number - 1] ??= { id: "level-" + number, name: preview?.title ?? "Upcoming opportunity", role: "Future chapter",
      status: "Coming soon", description: preview?.description ?? "A job will appear here when this level is configured." };
  }
  return levels;
}
