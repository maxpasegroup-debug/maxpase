import type { ParticipantAssignment } from "./participant-assignments";
import { defaultWelcome, defaultChapters, type FutureChapters } from "./future-chapters";
import type { applicationService } from "./applications";
import type { onboardingService } from "./onboarding";
import type { LevelEligibility } from "./level-eligibility";
import { launchOpportunities } from "./in-house-opportunity";

type Application = Awaited<ReturnType<typeof applicationService.list>>["records"][number];
type Job = Awaited<ReturnType<typeof applicationService.opportunities>>["records"][number];
type Training = Awaited<ReturnType<typeof onboardingService.list>>["records"][number];

export type ParticipantLevelAssignment = { id: string; total: number; completed: number };

export type ParticipantLevel = {
  id: string; name: string; role: string; status: "Completed" | "Active" | "Available" | "Locked" | "Coming soon";
  code?: string; job?: Job; application?: Application; training?: Training; assignment?: ParticipantLevelAssignment; access?: LevelEligibility | null;
  progress?: number; description: string;
};

export function buildParticipantLevels({ profile, target, orientation, jobs, applications, training, assignments = [], selectedAssignmentId, eligibility, welcome = defaultWelcome, future = defaultChapters }: {
  profile: boolean; target: boolean; orientation: {ecosystem:boolean; plan:boolean}; jobs: Job[]; applications: Application[]; training: Training[];
  assignments?: Pick<ParticipantAssignment, "id" | "versionId" | "templateCode" | "total" | "completed">[];
  selectedAssignmentId?: string; welcome?: typeof defaultWelcome; future?: FutureChapters;
  eligibility: ReadonlyMap<string, LevelEligibility | null>;
}): ParticipantLevel[] {
  const orientationProgress = [true,profile,orientation.ecosystem,target,orientation.plan].filter(Boolean).length;
  const levels: ParticipantLevel[] = [{
    id: "level-1", name: welcome.title, role: "Participant", status: orientationProgress === 5 ? "Completed" : "Active",
    progress: orientationProgress * 20,
    description: welcome.description
  }];
  const chapters = launchOpportunities.map(template => {
    const records = applications.filter(row => row.code === template.code).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    const selection = assignments.find(row => row.id === selectedAssignmentId && row.templateCode === template.code);
    const application = records.find(row => selection && row.versionId === selection.versionId) ?? records.find(row => row.status === "OFFER_ACCEPTED") ?? records.find(row => !["WITHDRAWN","REJECTED","CLOSED","OFFER_DECLINED"].includes(row.status));
    const job = jobs.find(row => selection && row.id === selection.versionId) ?? jobs.find(row => row.code === template.code);
    const enrollment = training.find(row => row.reference === application?.reference && row.status !== "CANCELLED");
    const definition = job?.disclosure?.journey ?? application?.disclosure?.journey;
    return { template, application, job, enrollment, definition, selection };
  }).sort((a, b) => (a.definition?.order ?? a.template.order) - (b.definition?.order ?? b.template.order) || a.template.code.localeCompare(b.template.code));
  for (const entry of chapters) {
    const { template, application, job, enrollment, definition } = entry;
    const assignment = entry.selection ?? assignments.find(row => application?.versionId === row.versionId) ?? assignments.find(row => row.templateCode === template.code);
    const access = job ? eligibility.get(job.id) : undefined;
    const downstream = chapters.find(other => other.definition?.prerequisite?.sourceCode === template.code);
    const downstreamAccess = downstream?.job ? eligibility.get(downstream.job.id) : undefined;
    const assigned = application?.status === "OFFER_ACCEPTED";
    const workProgress = assignment ? (assignment.total ? Math.round(100 * assignment.completed / assignment.total) : undefined) : undefined;
    const finished = assignment?.total
      ? assignment.completed === assignment.total
      : assigned && enrollment?.readinessStatus === "READY" && (!downstream || downstreamAccess?.eligible === true || downstream.application?.status === "OFFER_ACCEPTED");
    const available = !!job && (!definition?.prerequisite || access?.eligible === true);
    const admissionGoal = downstream?.definition?.prerequisite?.verifiedAdmissions ?? 0;
    // Readiness is an independent approval after the required learning activities.
    const required = enrollment ? enrollment.orientation.required + enrollment.ojt.required + 1 + admissionGoal : 0;
    const done = enrollment ? enrollment.orientation.completed + enrollment.ojt.completed
      + Number(enrollment.readinessStatus === "READY") + Math.min(admissionGoal, downstreamAccess?.verified ?? 0) : 0;
    const trainingProgress = required && (!admissionGoal || downstreamAccess) ? Math.round(100 * done / required) : undefined;
    const progress = assignment?.total || !enrollment ? workProgress : trainingProgress;
    levels.push({
      id: "level-" + (levels.length + 1), code: template.code, name: definition?.title ?? template.name,
      role: job?.title ?? application?.title ?? template.role, job, application, training: enrollment,
      assignment: assignment ? { id: assignment.id, total: assignment.total, completed: assignment.completed } : undefined,
      access,
      status: finished ? "Completed" : assigned || assignment ? "Active" : available ? "Available" : "Locked",
      progress: finished ? 100 : progress,
      description: job?.description ?? (assigned ? "Open this level to work on your assigned small jobs." : application ? "Review your application and its next step for this opportunity." : "Published details for this opportunity will appear here.")
    });
  }
  future.forEach((chapter, index) => levels.push({ id: "level-" + (4 + index), name: chapter.title, role: "Future chapter",
    status: "Coming soon", description: chapter.description }));
  return levels;
}
