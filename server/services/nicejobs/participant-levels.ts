import { defaultWelcome, defaultChapters, type FutureChapters } from "./future-chapters";
import type { applicationService } from "./applications";
import type { onboardingService } from "./onboarding";
import type { LevelEligibility } from "./level-eligibility";
import { launchOpportunities } from "./in-house-opportunity";

type Application = Awaited<ReturnType<typeof applicationService.list>>["records"][number];
type Job = Awaited<ReturnType<typeof applicationService.opportunities>>["records"][number];
type Training = Awaited<ReturnType<typeof onboardingService.list>>["records"][number];

export type ParticipantLevel = {
  id: string; name: string; role: string; status: "Completed" | "Active" | "Available" | "Locked" | "Coming soon";
  code?: string; job?: Job; application?: Application; training?: Training; access?: LevelEligibility | null;
  progress?: number; description: string;
};

export function buildParticipantLevels({ profile, target, orientation, jobs, applications, training, eligibility, welcome = defaultWelcome, future = defaultChapters }: {
  profile: boolean; target: boolean; orientation: {ecosystem:boolean; plan:boolean}; jobs: Job[]; applications: Application[]; training: Training[];
  welcome?: typeof defaultWelcome; future?: FutureChapters;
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
    const application = records.find(row => row.status === "OFFER_ACCEPTED") ?? records.find(row => !["WITHDRAWN","REJECTED","CLOSED","OFFER_DECLINED"].includes(row.status));
    const job = jobs.find(row => row.code === template.code);
    const enrollment = training.find(row => row.reference === application?.reference && row.status !== "CANCELLED");
    const definition = job?.disclosure?.journey ?? application?.disclosure?.journey;
    return { template, application, job, enrollment, definition };
  }).sort((a, b) => (a.definition?.order ?? a.template.order) - (b.definition?.order ?? b.template.order) || a.template.code.localeCompare(b.template.code));
  for (const entry of chapters) {
    const { template, application, job, enrollment, definition } = entry;
    const access = job ? eligibility.get(job.id) : undefined;
    const downstream = chapters.find(other => other.definition?.prerequisite?.sourceCode === template.code);
    const downstreamAccess = downstream?.job ? eligibility.get(downstream.job.id) : undefined;
    const assigned = application?.status === "OFFER_ACCEPTED";
    const finished = assigned && enrollment?.readinessStatus === "READY" && (!downstream || downstreamAccess?.eligible === true || downstream.application?.status === "OFFER_ACCEPTED");
    const available = !!job && (!definition?.prerequisite || access?.eligible === true);
    const admissionGoal = downstream?.definition?.prerequisite?.verifiedAdmissions ?? 0;
    // Readiness is an independent approval after the required learning activities.
    const required = enrollment ? enrollment.orientation.required + enrollment.ojt.required + 1 + admissionGoal : 0;
    const done = enrollment ? enrollment.orientation.completed + enrollment.ojt.completed
      + Number(enrollment.readinessStatus === "READY") + Math.min(admissionGoal, downstreamAccess?.verified ?? 0) : 0;
    const progress = required && (!admissionGoal || downstreamAccess) ? Math.round(100 * done / required) : undefined;
    levels.push({
      id: "level-" + (levels.length + 1), code: template.code, name: definition?.title ?? template.name,
      role: job?.title ?? application?.title ?? template.role, job, application, training: enrollment, access,
      status: finished ? "Completed" : assigned ? "Active" : available ? "Available" : "Locked",
      progress: finished ? 100 : progress,
      description: job?.description ?? (application ? "Review your application and assigned learning for this opportunity." : "Published details for this opportunity will appear here.")
    });
  }
  future.forEach((chapter, index) => levels.push({ id: "level-" + (4 + index), name: chapter.title, role: "Future chapter",
    status: "Coming soon", description: chapter.description }));
  return levels;
}
