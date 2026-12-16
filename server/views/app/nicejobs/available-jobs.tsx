import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, Clock3, FileText, LockKeyhole, MapPin, Search } from "lucide-react";
import type { applicationService } from "@server/services/nicejobs/applications";
import { canApplyToRole, hasAvailableRole, levelRequirementLabel } from "@client/lib/job-level-requirement";
import { ApplicationCommand } from "@client/app/app/nicejobs/application-form";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { PostingRolePicker } from "./posting-role-picker";
import s from "@client/app/app/nicejobs/available-jobs.module.css";

type Jobs = Awaited<ReturnType<typeof applicationService.opportunities>>;
type Job = Jobs["records"][number];
type Query = Record<string, string | string[] | undefined>;
type Href = (changes: Record<string, string | undefined>) => string;

function employer(job: Job) {
  return job.disclosure?.posting?.companyName || job.disclosure?.brand || job.company;
}

function JobFacts({ job }: { job: Job }) {
  const engagement = job.engagement.replaceAll("_", " ").toLowerCase();
  return <p className={s.facts}>
    <span><Clock3 size={15} aria-hidden="true"/>{engagement[0].toUpperCase() + engagement.slice(1)}</span>
    {job.disclosure?.location && <span><MapPin size={15} aria-hidden="true"/>{job.disclosure.location}</span>}
  </p>;
}

function FixedSelection({ name, value, label, children }: { name: string; value: string; label: string; children: ReactNode }) {
  return <div className={s.selection}><span>{label}</span><strong>{children}</strong><HiddenField name={name} value={value}/></div>;
}

function SelectedJob({ job, realm, preferredRole, divisionId, applicationBase, journeyHref }: {
  job: Job; realm: string; preferredRole?: string; divisionId?: string; applicationBase: string; journeyHref: string;
}) {
  const singleRole = job.roles?.length === 1 ? job.roles[0] : undefined;
  const singleArea = job.areas.length === 1 ? job.areas[0] : undefined;
  const full = !!job.roles?.length && job.roles.every(role => role.remaining === 0);
  return <>
    <header className={s.jobHeader}>
      <div className={s.employer}><Building2 size={18} aria-hidden="true"/>{employer(job)}</div>
      <h1>{job.title}</h1>
      <JobFacts job={job}/>
    </header>
    <div className={s.columns}>
      <section className={s.overview} aria-label="Job details">
        {job.description && <div className={s.block}><h2>About the role</h2><p className={s.description}>{job.description}</p></div>}
        {!!job.roles?.length && <div className={s.block}><h2>Who can apply</h2>
          <ul className={s.roles}>{job.roles.map(role => <li key={role.id}>
            <div><strong>{role.title}</strong><p>{levelRequirementLabel(role.minimumCompletedLevels)}
              {!!role.minimumCompletedLevels && role.completedLevels !== undefined && <> · You’ve completed {role.completedLevels}</>}</p></div>
            <span className={s.vacancies} data-open={canApplyToRole(role)}>{role.remaining ? role.remaining + " open" : "Full"}</span>
          </li>)}</ul>
        </div>}
        <NativeDisclosure title={<span className={s.termsTitle}><FileText size={17} aria-hidden="true"/>Opportunity terms</span>} className={s.terms}>
          <OpportunityDisclosure roles={job.roles} disclosure={job.disclosure}/>
        </NativeDisclosure>
      </section>
      <section className={s.apply} aria-labelledby="start-heading">
        <h2 id="start-heading">Your application</h2>
        {hasAvailableRole(job.roles) && job.areas.length > 0 ? <>
          <p>Start a draft to complete your application.</p>
          <ApplicationCommand realm={realm} operation="CREATE" versionId={job.id} label="Start application" base={applicationBase}>
            {singleRole ? <FixedSelection name="postingRoleId" value={singleRole.id} label="Job">{singleRole.title}</FixedSelection> :
              <PostingRolePicker roles={job.roles} preferred={preferredRole}/>}
            {singleArea ? <FixedSelection name="divisionId" value={singleArea.divisionId} label="Business division">{singleArea.division.name}</FixedSelection> :
              <ChoiceField name="divisionId" required label="Business division" defaultValue={divisionId} placeholder="Choose a division"
                options={job.areas.map(area => ({ value: area.divisionId, label: area.division.name }))}/>}
          </ApplicationCommand>
        </> : <div className={s.unavailable}><LockKeyhole size={18} aria-hidden="true"/>
          <p>{full ? "All openings are filled." : !job.areas.length ? "No business division is accepting applications." : "You haven’t met the level requirements for an open job here yet."}</p>
          {!full && job.areas.length > 0 && <Anchor href={journeyHref}>View my journey <ArrowRight size={16} aria-hidden="true"/></Anchor>}
        </div>}
      </section>
    </div>
  </>;
}

export function AvailableJobs({ jobs, realm, base, query, href, navigation }: {
  jobs: Jobs; realm: string; base: string; query: Query; href: Href; navigation: ReactNode;
}) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] : undefined;
  const selected = jobs.records.find(job => job.id === value("versionId"));
  const search = value("search") ?? "";
  const cursor = value("cursor");
  const listHref = href({ view: "apply", versionId: undefined, cursor });
  const reset = href({ view: "apply", versionId: undefined, divisionId: undefined, search: undefined, status: undefined, interviewFrom: undefined, interviewTo: undefined });
  const filtered = Boolean(search || value("divisionId") || value("versionId") || value("interviewFrom") || value("interviewTo"));
  return <div className={s.page}>
    {selected ? <>
      <div className={s.toolbar}><Anchor className={s.back} href={listHref}><ArrowLeft size={16} aria-hidden="true"/>Available jobs</Anchor>{navigation}</div>
      <SelectedJob job={selected} realm={realm} preferredRole={value("postingRoleId")} divisionId={value("divisionId")}
        journeyHref={base + "?view=journey-map"} applicationBase={href({ view: "my-applications", versionId: undefined, status: undefined, divisionId: undefined, search: undefined })}/>
    </> : <>
      <header className={s.toolbar}><h1>Available jobs</h1>{navigation}</header>
      <Form key={search} className={s.search} method="get" action={base} role="search" aria-label="Find available jobs">
        <WorkspaceReturnFields query={query}/><HiddenField name="view" value="apply"/>
        {["companyId", "divisionId", "interviewFrom", "interviewTo"].map(key => value(key) && <HiddenField key={key} name={key} value={value(key)}/>)}
        <TextField type="search" label="Job title" name="search" placeholder="Search by job title" maxLength={120} defaultValue={search} startContent={<Search size={17} aria-hidden="true"/>}/>
        <Button type="submit" color="primary">Search</Button>{filtered && <Anchor href={reset}>Clear filters</Anchor>}
      </Form>
      {jobs.records.length ? <section aria-labelledby="available-jobs-results">
        <h2 id="available-jobs-results" className={s.resultsTitle}>{jobs.records.length} {jobs.records.length === 1 ? "posting" : "postings"}{cursor || jobs.nextCursor ? " on this page" : ""}</h2>
        <div className={s.list}>{jobs.records.map(job => <article key={job.id} className={s.row}>
          <span className={s.jobIcon}><BriefcaseBusiness size={20} aria-hidden="true"/></span>
          <div><p className={s.company}>{employer(job)}</p>
            <h3><Anchor href={href({ view: "apply", versionId: job.id, cursor })}>{job.title}</Anchor></h3>
            <JobFacts job={job}/></div>
          <span className={s.viewJob} aria-hidden="true">View job <ArrowRight size={16}/></span>
        </article>)}</div>
      </section> : <section className={s.empty}>
        <BriefcaseBusiness size={24} aria-hidden="true"/>
        <h2>{value("versionId") ? "This posting is unavailable" : filtered ? "No matching jobs" : cursor || jobs.nextCursor ? "No jobs on this page" : "No open jobs right now"}</h2>
        <p>{value("versionId") ? "Browse available jobs to find another opportunity." : filtered ? "Try another job title or clear your filters." : cursor || jobs.nextCursor ? "Use the page links to keep browsing." : "New postings will appear here when applications open."}</p>
        {value("versionId") && <Anchor href={reset}>Browse available jobs <ArrowRight size={16} aria-hidden="true"/></Anchor>}
      </section>}
    </>}
    {(cursor && !selected || jobs.nextCursor) && <nav aria-label="Results pages" className={s.pager}>
      {cursor && !selected && <Anchor href={href({ view: "apply", cursor: undefined })}>First page</Anchor>}
      {jobs.nextCursor && <Anchor href={href({ view: "apply", cursor: jobs.nextCursor })}>Next page <ArrowRight size={16} aria-hidden="true"/></Anchor>}
    </nav>}
  </div>;
}
