import { initialJourneyJobs, journeyJobKey, orderedJourneyJobs } from "@client/lib/journey-job-placement";
import { launchOpportunities } from "./in-house-opportunity";
import type { OpportunityConfiguration } from "./opportunity-configuration";
import type { LevelEligibility } from "./level-eligibility";

type ChapterRecord = { roles?: { id: string; title: string }[]; title: string; code: string; disclosure: { journey?: OpportunityConfiguration["journey"] } | null };
type ChapterApplication = ChapterRecord & { postingRoleId?: string | null; id?: string; versionId: string; updatedAt: Date; status: string; reference: string };
type ChapterAssignment = { applicationId?: string | null; id: string; templateCode: string; versionId: string; completed: number; total: number };

export function catalogJobKeys(jobs: (Pick<ChapterRecord, "code" | "roles"> & { listedAt?: Date })[], applications: Pick<ChapterApplication, "code" | "postingRoleId" | "status">[],
  saved = initialJourneyJobs) {
  const published = [...jobs].sort((a, b) => (a.listedAt?.getTime() ?? 0) - (b.listedAt?.getTime() ?? 0) || a.code.localeCompare(b.code));
  const keys = published.flatMap(job => job.roles?.length ? job.roles.map(role => journeyJobKey(job.code, role.id)) : [job.code]);
  const retained = applications.filter(app => !["REJECTED", "WITHDRAWN", "OFFER_DECLINED", "CLOSED"].includes(app.status));
  return orderedJourneyJobs(saved, [...keys, ...retained.map(app => journeyJobKey(app.code, app.postingRoleId))]);
}

export function welcomeProgress(profile: boolean, target: boolean, ecosystem: boolean, plan: boolean) {
  return [true, profile, target, ecosystem, plan].filter(Boolean).length * 20;
}

export function resolveJourneyChapters<J extends ChapterRecord & { id: string }, A extends ChapterApplication,
  T extends { reference: string; status: string; readinessStatus: string }>({
  jobs, applications, training, assignments, levelJobs, eligibility, selectedAssignmentId, exactRoles = false,
}: {
  jobs: J[]; applications: A[]; training: T[]; assignments: ChapterAssignment[]; levelJobs?: (string | null)[]; exactRoles?: boolean;
  eligibility: ReadonlyMap<string, LevelEligibility | null>; selectedAssignmentId?: string;
}) {
  const templates = levelJobs ? levelJobs.flatMap((key, index) => {
    if (!key) return [];
    const [code, savedRoleId] = key.split("/");
    const launch = launchOpportunities.find(role => role.code === code);
    const published = jobs.find(job => job.code === code);
    const roleId = savedRoleId ?? (exactRoles ? undefined : published?.roles?.[0]?.id);
    const title = (roleId ? published?.roles?.find(role => role.id === roleId)?.title : published?.title)
      ?? applications.find(row => row.code === code && (exactRoles ? (row.postingRoleId ?? undefined) === roleId : !roleId || row.postingRoleId === roleId))?.title;
    return [{ code, roleId, name: (roleId ? title : launch?.name ?? title) ?? "Job opportunity", role: title ?? launch?.role ?? "Participant", order: index }];
  }) : launchOpportunities.map(template => ({ ...template, roleId: undefined }));
  const chapters = templates.map(template => {
    const { code, roleId } = template;
    const records = applications.filter(row => row.code === code && (exactRoles ? (row.postingRoleId ?? undefined) === roleId : !roleId || row.postingRoleId === roleId))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    const matchingAssignments = assignments.filter(row => {
      if (row.templateCode !== code) return false;
      if (!roleId && (!exactRoles || !templates.some(other => other.code === code && other.roleId))) return true;
      const accepted = applications.filter(app => app.code === code && app.versionId === row.versionId && app.status === "OFFER_ACCEPTED");
      const origin = row.applicationId ? accepted.find(app => app.id === row.applicationId) : accepted.length === 1 ? accepted[0] : null;
      return !!origin && (origin.postingRoleId ?? undefined) === roleId;
    });
    const selection = matchingAssignments.find(row => row.id === selectedAssignmentId);
    const application = records.find(row => selection && row.versionId === selection.versionId && row.status === "OFFER_ACCEPTED") ?? records.find(row => row.status === "OFFER_ACCEPTED") ?? records.find(row => !["WITHDRAWN","REJECTED","CLOSED","OFFER_DECLINED"].includes(row.status));
    const eligibleJobs = jobs.filter(row => row.code === code && (roleId ? row.roles?.some(role => role.id === roleId) : !exactRoles || !row.roles?.length));
    const job = eligibleJobs.find(row => selection && row.id === selection.versionId) ?? eligibleJobs[0];
    const enrollment = training.find(row => row.reference === application?.reference && row.status !== "CANCELLED");
    const definition = job?.disclosure?.journey ?? application?.disclosure?.journey;
    return { template, application, job, enrollment, definition, selection, matchingAssignments };
  });
  if (!levelJobs) chapters.sort((a, b) => (a.definition?.order ?? a.template.order) - (b.definition?.order ?? b.template.order) || a.template.code.localeCompare(b.template.code));
  return chapters.map(entry => {
    const { template, application, job, enrollment, definition } = entry;
    const assignment = entry.selection ?? entry.matchingAssignments.find(row => application?.versionId === row.versionId) ?? entry.matchingAssignments[0];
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
