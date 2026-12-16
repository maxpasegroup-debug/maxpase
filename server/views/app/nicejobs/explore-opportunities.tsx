import { hasAvailableRole } from "@client/lib/job-level-requirement";
import { PostingAccessList } from "@client/app/app/nicejobs/posting-access-list";
import { Feedback } from "@client/components/ui/feedback";
import { OpportunitiesSkeleton } from "@client/components/ui/loading-skeleton";
import { Anchor, Link } from "@client/components/ui/navigation";
import { ArrowRight, BriefcaseBusiness, GraduationCap, Users } from "lucide-react";
import { ZodError } from "zod";
import { AccessError } from "@server/services/authorization/engine";
import { applicationService } from "@server/services/nicejobs/applications";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { redirect } from "next/navigation";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { readParticipantAssignments } from "@server/services/nicejobs/participant-assignments";
import { trainingJobsHref } from "@server/services/nicejobs/in-house-opportunity";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import styles from "@client/app/app/nicejobs/explore-opportunities.module.css";

import { browseContext, ExploreHeading, OpportunitySearch, opportunityHref, RoleListing } from "./opportunity-browse";

type Query = Record<string, string | string[] | undefined>;

function queryValue(query: Query, key: string) {
  return typeof query[key] === "string" ? query[key] as string : "";
}

function ExploreState({ title, message, href, label, retry = false }: { title: string; message: string; href?: string; label?: string; retry?: boolean }) {
  const Action = retry ? Anchor : Link;
  return <Feedback className={styles.state}><h2>{title}</h2><p>{message}</p>{href && <Action href={href}>{label ?? "Try again"} <ArrowRight size={16} aria-hidden="true"/></Action>}</Feedback>;
}

export function ExploreLoading() {
  return <div className={styles.explore}><ExploreHeading /><OpportunitiesSkeleton label="Loading opportunities…" branded /></div>;
}

export async function ExploreOpportunities({ userId, base, query }: { userId: string; base: string; query: Query }) {
  const search = queryValue(query, "search").trim();
  const divisionId = queryValue(query, "divisionId");
  const after = queryValue(query, "cursor");
  const versionId = queryValue(query, "versionId");
  const heading = <ExploreHeading />;

  const context = browseContext(query);
  if (versionId) redirect(opportunityHref(base, "opportunity-details", { versionId, ...context }));
  try {
    const [page, options, assignments] = await Promise.all([
      applicationService.opportunities(userId,{search,...(divisionId ? {divisionId} : {}),...(after ? {after} : {}),limit:12}),
      applicationService.options(userId,true), dashboardRead(() => readParticipantAssignments(userId))
    ]);
    const statuses = new Map(await Promise.all(page.records.map(async job => {
      const [applications, eligibility] = await Promise.all([
        dashboardRead(() => applicationService.list(userId,true,{versionId:job.id,recent:true,limit:1})),
        job.disclosure?.journey?.prerequisite ? dashboardRead(() => applicationService.levelEligibility(userId,job.id)) : null
      ]);
      const app = applications.data?.records[0], assignment = assignments.data?.find(a => a.versionId === job.id);
      const enrolled = !assignment && app?.status === "OFFER_ACCEPTED" ? await dashboardRead(() => onboardingService.enrollment(userId,app.reference)) : null;
      const training = assignment
        ? assignment.total ? `${assignment.completed} of ${assignment.total} small jobs completed` : "Awaiting your first small job"
        : enrolled?.data?.status.replaceAll("_", " ").toLowerCase();
      const incentives = job.disclosure?.incentives;
      return [job.id, {
        eligibility: eligibility ? eligibility.data ? eligibility.data.eligible ? "Level requirements met" : "Level requirements pending" : "Eligibility unavailable" : hasAvailableRole(job.roles) ? "Open for applications" : "Level requirements pending",
        available: hasAvailableRole(job.roles) && (!eligibility || eligibility.data?.eligible === true),
        application: assignment ? "Active assignment" : assignments.status === "UNAVAILABLE" ? "Assignment status unavailable" : app ? app.status.replaceAll("_", " ").toLowerCase() : applications.status === "UNAVAILABLE" ? "Unavailable" : "No application",
        training: training || (applications.status === "UNAVAILABLE" || enrolled?.status === "UNAVAILABLE" ? "Unavailable" : app?.status === "OFFER_ACCEPTED" ? "Awaiting enrollment" : "After offer acceptance"),
        trainingHref: assignment ? trainingJobsHref(base, assignment.id, assignment.templateCode) : null,
        incentives: incentives && incentives !== "Pending confirmation" && incentives !== "Not applicable" ? "Terms published" : incentives || "See compensation terms",
      }] as const;
    })));
    return <div className={styles.explore}>
      {heading}
      <OpportunitySearch base={base} search={search} divisionId={divisionId} divisions={options.divisions}/>
      {page.records.length ? <section aria-labelledby="published-roles">
        <div className={styles.sectionHeading}>
          <h2 id="published-roles">{search || divisionId ? "Matching roles" : "Published roles"}</h2>
          <span>{after || page.nextCursor ? `${page.records.length} on this page` : page.records.length}</span>
        </div>
        <div className={styles.list}>
          {[...page.records].sort((a, b) => Number(b.code === "JOB-001") - Number(a.code === "JOB-001")).map(job => {
            const status = statuses.get(job.id)!;
            const employer = job.disclosure?.legalEmployer ?? job.company;
            const brand = job.disclosure?.posting?.companyName || job.disclosure?.brand || employer;
            const Icon = job.code === "JOB-001" ? GraduationCap : job.code === "JOB-DCM" ? Users : BriefcaseBusiness;
            return <RoleListing key={job.id} title={job.title} brand={brand} icon={Icon} summary={job.description}
              status={status.eligibility} available={status.available} trainingHref={status.trainingHref}
              detailsHref={opportunityHref(base, "opportunity-details", { versionId: job.id, ...context })} facts={<>
                {brand !== employer && <div><dt>Employer</dt><dd>{employer}</dd></div>}
                <div><dt>Application</dt><dd>{status.application}</dd></div>
                <div><dt>Training</dt><dd>{status.training}</dd></div>
                <div><dt>Incentives</dt><dd>{status.incentives}</dd></div>
              </>}>
              <PostingAccessList roles={job.roles} applyHref={status.available ? roleId => opportunityHref(base, "apply", { versionId: job.id, postingRoleId: roleId }) : undefined}/>
            </RoleListing>;
          })}
        </div>
      </section> : <ExploreState title={page.nextCursor ? "No jobs on this page" : search || divisionId ? "No matching jobs" : "No jobs are open right now"} message={page.nextCursor ? "Other published jobs may be on the next page." : search || divisionId ? "Try another job title or area." : "Approved jobs will appear here when applications open."} href={search || divisionId ? opportunityHref(base, "opportunities") : undefined} label="Show all jobs" />}
      {(after || page.nextCursor) && <nav className={styles.pages} aria-label="Result pages">
        {after && <Link className={styles.clear} href={opportunityHref(base, "opportunities", browseContext({ search, divisionId }))}>First page</Link>}
        {page.nextCursor && <Link className={styles.more} href={opportunityHref(base, "opportunities", { ...context, cursor: page.nextCursor })}>Next page <ArrowRight size={17} aria-hidden="true" /></Link>}</nav>}
    </div>;
  } catch (error) {
    if (error instanceof AccessError) return <div className={styles.explore}>{heading}<ExploreState title="Opportunities are not available to this account" message="Your access may need to be reviewed." href={`${base}?view=worker-profile`} label="My profile" /></div>;
    if (error instanceof ZodError) return <div className={styles.explore}>{heading}<ExploreState title="Check your search" message="The search or filter could not be used. Please start again." href={opportunityHref(base, "opportunities")} label="Clear filters" /></div>;
    if (!(error instanceof NiceJobsUnavailable)) safeDiagnostic("operation_failed");
    return <div className={styles.explore}>{heading}<ExploreState title={error instanceof NiceJobsUnavailable ? "Opportunities are temporarily unavailable" : "We could not load opportunities"} message="Please try again shortly." retry href={opportunityHref(base, "opportunities", context)} /></div>;
  }
}
