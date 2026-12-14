import type { ParticipantAssignment } from "./participant-assignments";
import { defaultWelcome, defaultChapters, type FutureChapters } from "./future-chapters";
import type { applicationService } from "./applications";
import type { onboardingService } from "./onboarding";
import type { LevelEligibility } from "./level-eligibility";
import { resolveJourneyChapters, welcomeProgress } from "./journey-chapter-progress";
import { hasAvailableRole } from "@client/lib/job-level-requirement";

type Application = Awaited<ReturnType<typeof applicationService.list>>["records"][number];
type Job = Awaited<ReturnType<typeof applicationService.opportunities>>["records"][number];
type Training = Awaited<ReturnType<typeof onboardingService.list>>["records"][number];

export type ParticipantLevelAssignment = { id: string; total: number; completed: number };

export type ParticipantLevel = {
  id: string; name: string; role: string; status: "Completed" | "Active" | "Available" | "Locked" | "Coming soon";
  code?: string; job?: Job; application?: Application; training?: Training; assignment?: ParticipantLevelAssignment; access?: LevelEligibility | null;
  progress?: number; description: string;
  openings?: { versionId: string; company: string; role: NonNullable<Job["roles"]>[number] }[];
};

export function buildParticipantLevels({ profile, target, orientation, jobs, applications, training, assignments = [], selectedAssignmentId, eligibility, welcome = defaultWelcome, future = defaultChapters, levelJobs }: {
  profile: boolean; target: boolean; orientation: {ecosystem:boolean; plan:boolean}; jobs: Job[]; applications: Application[]; training: Training[];
  assignments?: Pick<ParticipantAssignment, "id" | "versionId" | "templateCode" | "total" | "completed">[];
  selectedAssignmentId?: string; welcome?: typeof defaultWelcome; future?: FutureChapters; levelJobs?: (string | null)[];
  eligibility: ReadonlyMap<string, LevelEligibility | null>;
}): ParticipantLevel[] {
  const orientationProgress = welcomeProgress(profile, target, orientation.ecosystem, orientation.plan);
  const levels: ParticipantLevel[] = [{
    id: "level-1", name: welcome.title, role: "Participant", status: orientationProgress === 100 ? "Completed" : "Active",
    progress: orientationProgress,
    description: welcome.description
  }];
  const chapters = resolveJourneyChapters({ jobs, applications, training, assignments, selectedAssignmentId, eligibility, levelJobs });
  for (const { template, application, job, enrollment, definition, assignment, access, downstream, downstreamAccess, assigned, finished } of chapters) {
    const workProgress = assignment?.total ? Math.round(100 * assignment.completed / assignment.total) : undefined;
    const available = !!job && hasAvailableRole(job.roles) && (!definition?.prerequisite || access?.eligible === true);
    const admissionGoal = downstream?.definition?.prerequisite?.verifiedAdmissions ?? 0;
    // Readiness is an independent approval after the required learning activities.
    const required = enrollment ? enrollment.orientation.required + enrollment.ojt.required + 1 + admissionGoal : 0;
    const done = enrollment ? enrollment.orientation.completed + enrollment.ojt.completed
      + Number(enrollment.readinessStatus === "READY") + Math.min(admissionGoal, downstreamAccess?.verified ?? 0) : 0;
    const trainingProgress = required && (!admissionGoal || downstreamAccess) ? Math.round(100 * done / required) : undefined;
    const progress = assignment?.total || !enrollment ? workProgress : trainingProgress;
    const number = levelJobs ? levelJobs.indexOf(template.code) + 1 : levels.length + 1;
    levels[number - 1] = {
      id: "level-" + number, code: template.code, name: definition?.title ?? template.name,
      role: job?.title ?? application?.title ?? template.role, job, application, training: enrollment,
      assignment: assignment ? { id: assignment.id, total: assignment.total, completed: assignment.completed } : undefined,
      access,
      status: finished ? "Completed" : assigned || assignment ? "Active" : available ? "Available" : "Locked",
      progress: finished ? 100 : progress,
      description: job?.description ?? (assigned ? "Open this level to work on your assigned small jobs." : application ? "Review your application and its next step for this opportunity." : "Published details for this opportunity will appear here.")
    };
  }
  for (const number of [2, 3, 4, 5]) {
    const preview = future[number - 4];
    levels[number - 1] ??= { id: "level-" + number, name: preview?.title ?? "Upcoming opportunity", role: "Future chapter",
      status: "Coming soon", description: preview?.description ?? "A job will appear here when this level is configured." };
  }
  for (const job of jobs) {
    for (const role of job.roles ?? []) {
      const level = levels[role.minimumCompletedLevels - 1];
      if (level && role.remaining > 0) (level.openings ??= []).push({
        versionId: job.id, company: job.disclosure?.posting?.companyName || job.company, role,
      });
    }
  }
  return levels;
}
