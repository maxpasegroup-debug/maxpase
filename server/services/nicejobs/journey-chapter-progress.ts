import { launchOpportunities } from "./in-house-opportunity";
import type { OpportunityConfiguration } from "./opportunity-configuration";
import type { LevelEligibility } from "./level-eligibility";

type ChapterRecord = { title: string; code: string; disclosure: { journey?: OpportunityConfiguration["journey"] } | null };
type ChapterApplication = ChapterRecord & { versionId: string; updatedAt: Date; status: string; reference: string };
type ChapterAssignment = { id: string; templateCode: string; versionId: string; completed: number; total: number };

export function welcomeProgress(profile: boolean, target: boolean, ecosystem: boolean, plan: boolean) {
  return [true, profile, target, ecosystem, plan].filter(Boolean).length * 20;
}

export function resolveJourneyChapters<J extends ChapterRecord & { id: string }, A extends ChapterApplication,
  T extends { reference: string; status: string; readinessStatus: string }>({
  jobs, applications, training, assignments, levelJobs, eligibility, selectedAssignmentId,
}: {
  jobs: J[]; applications: A[]; training: T[]; assignments: ChapterAssignment[]; levelJobs?: (string | null)[];
  eligibility: ReadonlyMap<string, LevelEligibility | null>; selectedAssignmentId?: string;
}) {
  const templates = levelJobs ? levelJobs.flatMap((code, index) => {
    if (!code) return [];
    const launch = launchOpportunities.find(role => role.code === code);
    const title = jobs.find(job => job.code === code)?.title ?? applications.find(row => row.code === code)?.title;
    return [{ code, name: launch?.name ?? title ?? "Job opportunity", role: title ?? launch?.role ?? "Participant", order: index }];
  }) : launchOpportunities;
  const chapters = templates.map(template => {
    const records = applications.filter(row => row.code === template.code).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    const selection = assignments.find(row => row.id === selectedAssignmentId && row.templateCode === template.code);
    const application = records.find(row => selection && row.versionId === selection.versionId) ?? records.find(row => row.status === "OFFER_ACCEPTED") ?? records.find(row => !["WITHDRAWN","REJECTED","CLOSED","OFFER_DECLINED"].includes(row.status));
    const job = jobs.find(row => selection && row.id === selection.versionId) ?? jobs.find(row => row.code === template.code);
    const enrollment = training.find(row => row.reference === application?.reference && row.status !== "CANCELLED");
    const definition = job?.disclosure?.journey ?? application?.disclosure?.journey;
    return { template, application, job, enrollment, definition, selection };
  });
  if (!levelJobs) chapters.sort((a, b) => (a.definition?.order ?? a.template.order) - (b.definition?.order ?? b.template.order) || a.template.code.localeCompare(b.template.code));
  return chapters.map(entry => {
    const { template, application, job, enrollment, definition } = entry;
    const assignment = entry.selection ?? assignments.find(row => application?.versionId === row.versionId) ?? assignments.find(row => row.templateCode === template.code);
    const access = job ? eligibility.get(job.id) : undefined;
    const downstream = chapters.find(other => other.definition?.prerequisite?.sourceCode === template.code);
    const downstreamAccess = downstream?.job ? eligibility.get(downstream.job.id) : undefined;
    const assigned = application?.status === "OFFER_ACCEPTED";
    const finished = assignment?.total
      ? assignment.completed === assignment.total
      : assigned && enrollment?.readinessStatus === "READY" && (!downstream || downstreamAccess?.eligible === true || downstream.application?.status === "OFFER_ACCEPTED");
    return { template, application, job, enrollment, definition, assignment, access, downstream, downstreamAccess, assigned, finished };
  });
}
