import { HiddenField } from "@client/components/ui/hidden-field";
import { Image } from "@client/components/ui/media";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { OpportunitiesSkeleton } from "@client/components/ui/loading-skeleton";
import { Link } from "@client/components/ui/navigation";
import { ArrowRight, BriefcaseBusiness, GraduationCap, Search, Users } from "lucide-react";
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

type Query = Record<string, string | string[] | undefined>;

function queryValue(query: Query, key: string) {
  return typeof query[key] === "string" ? query[key] as string : "";
}

function exploreHref(base: string, values: Record<string, string>) {
  const params = new URLSearchParams({ view: "opportunities" });
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  return `${base}?${params}`;
}

function ExploreState({ title, message, href, label }: { title: string; message: string; href?: string; label?: string }) {
  return <Feedback className={styles.state}><BriefcaseBusiness size={24} aria-hidden="true" /><h2>{title}</h2><p>{message}</p>{href && <Link href={href}>{label ?? "Try again"}<ArrowRight size={17} aria-hidden="true" /></Link>}</Feedback>;
}

function ExploreHeading() {
  return <header className={styles.heading}>
    <div className={styles.heroArt}><Image src="/images/nicejobs-guided-practice.webp" alt="" fill loading="eager" sizes="(max-width: 850px) 48vw, 480px" /></div>
    <div className={styles.intro}>
      <h1>Explore Opportunities</h1>
      <p>Find a role that fits your interests. Review its requirements and terms before you apply.</p>
    </div>
  </header>;
}

export function ExploreLoading() {
  return <div className={styles.explore}><ExploreHeading /><OpportunitiesSkeleton label="Loading opportunities..." /></div>;
}

export async function ExploreOpportunities({ userId, base, query }: { userId: string; base: string; query: Query }) {
  const search = queryValue(query, "search").trim();
  const divisionId = queryValue(query, "divisionId");
  const after = queryValue(query, "cursor");
  const versionId = queryValue(query, "versionId");
  const heading = <ExploreHeading />;

  if (versionId) redirect(base + "?view=opportunity-details&versionId=" + encodeURIComponent(versionId));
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
        eligibility: eligibility ? eligibility.data ? eligibility.data.eligible ? "Level requirements met" : "Level requirements pending" : "Eligibility unavailable" : "Open for applications",
        available: !eligibility || eligibility.data?.eligible === true,
        application: assignment ? "Active assignment" : assignments.status === "UNAVAILABLE" ? "Assignment status unavailable" : app ? app.status.replaceAll("_", " ").toLowerCase() : applications.status === "UNAVAILABLE" ? "Unavailable" : "No application",
        training: training || (applications.status === "UNAVAILABLE" || enrolled?.status === "UNAVAILABLE" ? "Unavailable" : app?.status === "OFFER_ACCEPTED" ? "Awaiting enrollment" : "After offer acceptance"),
        trainingHref: assignment ? trainingJobsHref(base, assignment.id, assignment.templateCode) : null,
        incentives: incentives && incentives !== "Pending confirmation" && incentives !== "Not applicable" ? "Terms published" : incentives || "See compensation terms",
      }] as const;
    })));
    const values = { search, divisionId };
    return <div className={styles.explore}>
      {heading}
      <Form action={base} method="get" role="search" className={styles.filters} key={JSON.stringify(values)}>
        <HiddenField name="view" value="opportunities" />
        <div className={styles.field}>
          <label htmlFor="opportunity-search">Search job titles</label>
          <TextField id="opportunity-search" startContent={<Search size={17} aria-hidden="true" />}
            name="search" type="search" maxLength={120} defaultValue={search} placeholder="Search by title" aria-label="Search job titles" />
        </div>
        <div className={styles.field}>
          <span>Area</span>
          <ChoiceField name="divisionId" defaultValue={divisionId} aria-label="Area"
            options={[{ value: "", label: "All areas" }, ...options.divisions.map(division => ({ value: division.id, label: division.name }))]} />
        </div>
        <div className={styles.filterActions}>
          <Button type="submit" color="primary">Show jobs</Button>
          {(search || divisionId) && <Link className={styles.clear} href={exploreHref(base, {})}>Clear filters</Link>}
        </div>
      </Form>
      {page.records.length ? <section aria-labelledby="published-roles">
        <div className={styles.sectionHeading}>
          <h2 id="published-roles">{search || divisionId ? "Matching roles" : "Published roles"}</h2>
          <span>{after || page.nextCursor ? `${page.records.length} on this page` : page.records.length}</span>
        </div>
        <div className={styles.list}>
          {[...page.records].sort((a, b) => Number(b.code === "JOB-001") - Number(a.code === "JOB-001")).map(job => {
            const status = statuses.get(job.id)!;
            const employer = job.disclosure?.legalEmployer ?? job.company;
            const brand = job.disclosure?.brand || employer;
            const Icon = job.code === "JOB-001" ? GraduationCap : job.code === "JOB-DCM" ? Users : BriefcaseBusiness;
            return <article className={styles.job} key={job.id}>
              <div className={styles.cardTop}>
                <div className={styles.brand}><span className={styles.brandIcon}><Icon size={19} aria-hidden="true" /></span>{brand}</div>
                <span className={styles.eligibility} data-available={status.available}>{status.eligibility}</span>
              </div>
              <h3>{job.title}</h3>
              {job.description && <p className={styles.summary}>{job.description}</p>}
              <dl className={styles.facts}>
                {brand !== employer && <div><dt>Employer</dt><dd>{employer}</dd></div>}
                <div><dt>Application</dt><dd>{status.application}</dd></div>
                <div><dt>Training</dt><dd>{status.training}</dd></div>
                <div><dt>Incentives</dt><dd>{status.incentives}</dd></div>
              </dl>
              {status.trainingHref && <Link className={styles.details} href={status.trainingHref} aria-label={`Open training jobs for ${job.title}`}>Open training jobs <ArrowRight size={16} aria-hidden="true"/></Link>}
              <Link className={status.trainingHref ? styles.clear : styles.details} href={base+"?view=opportunity-details&versionId="+encodeURIComponent(job.id)} aria-label={`View details for ${job.title}`}>
                View details <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>;
          })}
        </div>
      </section> : <ExploreState title={page.nextCursor ? "No jobs on this page" : search || divisionId ? "No matching jobs" : "No jobs are open right now"} message={page.nextCursor ? "Other published jobs may be on the next page." : search || divisionId ? "Try another job title or area." : "Approved jobs will appear here when applications open."} href={search || divisionId ? exploreHref(base, {}) : undefined} label="Show all jobs" />}
      {page.nextCursor && <Link className={styles.more} href={exploreHref(base, { ...values, cursor: page.nextCursor })}>Next page <ArrowRight size={17} aria-hidden="true" /></Link>}
    </div>;
  } catch (error) {
    if (error instanceof AccessError) return <div className={styles.explore}>{heading}<ExploreState title="Opportunities are not available to this account" message="Your access may need to be reviewed." href={`${base}?view=worker-profile`} label="My profile" /></div>;
    if (error instanceof ZodError) return <div className={styles.explore}>{heading}<ExploreState title="Check your search" message="The search or filter could not be used. Please start again." href={exploreHref(base, {})} label="Clear filters" /></div>;
    if (!(error instanceof NiceJobsUnavailable)) safeDiagnostic("operation_failed");
    return <div className={styles.explore}>{heading}<ExploreState title={error instanceof NiceJobsUnavailable ? "Opportunities are temporarily unavailable" : "We could not load opportunities"} message="Please try again shortly." href={exploreHref(base,{search,divisionId})} /></div>;
  }
}
