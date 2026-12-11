import { PostingRolePicker } from "./posting-role-picker";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, FileText, ListChecks, MapPin, Search } from "lucide-react";
import type { applicationService } from "@server/services/nicejobs/applications";
import { applicationStates } from "@server/services/nicejobs/application-configuration";
import { ApplicationCommand } from "@client/app/app/nicejobs/application-form";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Disclosure } from "@client/components/ui/disclosure";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import cards from "@client/app/app/nicejobs/explore-opportunities.module.css";
import styles from "@client/app/app/nicejobs/applicant-applications.module.css";

type Page<T extends (...args: never[]) => unknown> = Awaited<ReturnType<T>>;
type Application = Page<typeof applicationService.list>["records"][number];
type Job = Page<typeof applicationService.opportunities>["records"][number];
type Detail = Page<typeof applicationService.detail>;
type Href = (changes: Record<string, string | undefined>) => string;
type Query = Record<string, string | string[] | undefined>;

function label(value: string) {
  const words = value.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Status({ value }: { value: string }) {
  return <span className={styles.status} data-state={value}>{label(value)}</span>;
}

function ApplicationDate({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{date.toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  })} UTC</time>;
}

function ApplicationCard({ row, url }: { row: Application; url: string }) {
  return <article className={cards.job}>
    <div className={cards.cardTop}>
      <div className={cards.brand}><span className={cards.brandIcon}><Building2 size={18} aria-hidden="true"/></span>{row.company}</div>
      <Status value={row.status}/>
    </div>
    <h3><Anchor className={styles.titleLink} href={url}>{row.title}</Anchor></h3>
    <p className={styles.muted}>{row.division}</p>
    <dl className={cards.facts}>
      {row.applicationId && <div><dt>Application ID</dt><dd>{row.applicationId}</dd></div>}
      <div><dt>Submitted</dt><dd>{row.submittedAt ? <ApplicationDate date={row.submittedAt}/> : "Not submitted"}</dd></div>
      <div><dt>Next step</dt><dd>{row.nextStep}</dd></div>
    </dl>
    <Anchor className={cards.details} href={url}>{row.status === "DRAFT" ? "Open draft" : "View application"}<ArrowRight size={16} aria-hidden="true"/></Anchor>
  </article>;
}

function OpeningCard({ job, base, realm }: { job: Job; base: string; realm: string }) {
  return <article className={cards.job}>
    <div className={cards.cardTop}>
      <div className={cards.brand}><span className={cards.brandIcon}><BriefcaseBusiness size={18} aria-hidden="true"/></span>{job.disclosure?.posting?.companyName || job.disclosure?.brand || job.company}</div>
      <span className={cards.eligibility}>{label(job.engagement)}</span>
    </div>
    <h3>{job.title}</h3>
    {job.disclosure?.location && <p className={styles.location}><MapPin size={15} aria-hidden="true"/>{job.disclosure.location}</p>}
    {job.description && <p className={styles.description}>{job.description}</p>}
    <Disclosure title="Opportunity terms"><OpportunityDisclosure roles={job.roles} disclosure={job.disclosure}/></Disclosure>
    <div className={styles.start}>
      <ApplicationCommand realm={realm} operation="CREATE" versionId={job.id} label="Start application" base={base}>
        <PostingRolePicker roles={job.roles}/>
        <ChoiceField name="divisionId" required label="Business division" options={job.areas.map(area => ({ value: area.divisionId, label: area.division.name }))}/>
      </ApplicationCommand>
    </div>
  </article>;
}

export function ApplicantLists({ base, realm, query, href, jobs, applications, navigation }: {
  base: string; realm: string; query: Query; href: Href; navigation: ReactNode;
  jobs: Page<typeof applicationService.opportunities> | null; applications: Page<typeof applicationService.list> | null;
}) {
  const search = typeof query.search === "string" ? query.search : "";
  const status = typeof query.status === "string" ? query.status : "";
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const next = jobs?.nextCursor ?? applications?.nextCursor;
  const count = jobs ? jobs.records.length : applications?.records.length ?? 0;
  const filtered = Boolean(search || status || query.versionId || query.divisionId || query.interviewFrom || query.interviewTo);
  const listView = jobs ? "apply" : "my-applications";
  const reset = href({ view: listView, cursor: undefined, versionId: undefined, divisionId: undefined,
    search: undefined, status: undefined, interviewFrom: undefined, interviewTo: undefined });
  const applicationBase = href({ view: "my-applications", versionId: undefined, divisionId: undefined, status: undefined, search: undefined });
  return <div className={styles.page}>
    <header className={styles.heading}>
      <div><h1>{jobs ? "Available jobs" : "My Applications"}</h1>
        <p>{jobs ? "Review the role and its terms, then choose the business division you want to apply to." : "Continue a draft or check the next step for an application you’ve submitted."}</p></div>
      {navigation}
    </header>
    <Form action={base} method="get" role="search" aria-label={jobs ? "Find available jobs" : "Find my applications"} className={styles.filters} key={JSON.stringify([search,status,query.versionId])}>
      <WorkspaceReturnFields query={query}/><HiddenField name="view" value={listView}/>
      {["versionId","divisionId","companyId","interviewFrom","interviewTo"].map(key => typeof query[key] === "string" && <HiddenField key={key} name={key} value={query[key]}/>)}
      <TextField name="search" type="search" label={jobs ? "Job title" : "Application ID"} defaultValue={search}
        maxLength={120} startContent={<Search size={17} aria-hidden="true"/>}/>
      {!jobs && <ChoiceField name="status" label="Application status" defaultValue={status}
        options={[{ value: "", label: "All statuses" }, ...applicationStates.map(value => ({ value, label: label(value) }))]}/>}
      <div className={styles.actions}><Button type="submit" color="primary">Search</Button>{filtered && <Anchor href={reset}>Clear filters</Anchor>}</div>
    </Form>
    {count ? <section aria-labelledby="application-results">
      <div className={cards.sectionHeading}><h2 id="application-results">{jobs ? "Open roles" : "Your applications"}</h2><span>{count}{next || cursor ? " on this page" : ""}</span></div>
      <div className={cards.list}>
        {jobs?.records.map(job => <OpeningCard key={job.id} job={job} realm={realm} base={applicationBase}/>)}
        {applications?.records.map(row => <ApplicationCard key={row.reference} row={row} url={href({ view: "my-applications", reference: row.reference, cursor })}/>)}
      </div>
    </section> : <section className={styles.empty}>
      <span className={cards.brandIcon}>{jobs ? <BriefcaseBusiness aria-hidden="true"/> : <FileText aria-hidden="true"/>}</span>
      <h2>{next || cursor ? "No results on this page" : filtered ? "No matching results" : jobs ? "No open roles right now" : "No applications yet"}</h2>
      <p>{next ? "Continue to the next page to see more results." : filtered ? "Try a different search or clear your filters." : jobs ? "Published openings will appear here when applications open." : "Choose an available job to start your first application."}</p>
      {!filtered && !cursor && !jobs && <Anchor href={href({ view: "apply" })}>Browse available jobs <ArrowRight size={16} aria-hidden="true"/></Anchor>}
    </section>}
    {(cursor || next) && <nav className={styles.actions} aria-label="Results pages">
      {cursor && <Anchor href={href({ view: listView, cursor: undefined })}>First page</Anchor>}
      {next && <Anchor href={href({ view: listView, cursor: next })}>Next page <ArrowRight size={16} aria-hidden="true"/></Anchor>}
    </nav>}
  </div>;
}

export function ApplicantDetail({ detail, materials, back, nextStep, nextAction, questions, journey, profile, orientation, recruitment, appeal, withdrawal, training, earningGoal, invitation, navigation }: {
  detail: Detail; materials?: ReactNode; back: string; nextStep: string; nextAction?: { href: string; label: string }; navigation: ReactNode; questions: ReactNode; journey: ReactNode; profile: ReactNode;
  orientation: ReactNode; recruitment: ReactNode; appeal: ReactNode; withdrawal: ReactNode; training: ReactNode; earningGoal: ReactNode; invitation: ReactNode;
}) {
  const draft = detail.status === "DRAFT";
  return <div className={styles.page}>
    <header className={styles.heading}>
      <div><Anchor className={styles.back} href={back}><ArrowLeft size={16} aria-hidden="true"/>My Applications</Anchor>
        <div className={styles.titleRow}><h1>{detail.title}</h1><Status value={detail.status}/></div>
        <p>{detail.company} · {detail.division}</p></div>
      {navigation}
    </header>
    <div className={styles.nextStep}>
      <span className={cards.brandIcon}><ListChecks size={20} aria-hidden="true"/></span>
      <div><h2>Next step</h2><p>{nextStep}</p>{detail.candidateMessage && <p><strong>Reviewer message</strong> · {detail.candidateMessage}</p>}{nextAction && <Anchor className={styles.stepAction} href={nextAction.href}>{nextAction.label}<ArrowRight size={16} aria-hidden="true"/></Anchor>}</div>
    </div>
    {invitation}
    <div className={styles.columns}>
      <div className={styles.main}>
        {materials}
        {draft && questions}
        {!draft && journey && <div className={styles.panel}>{journey}</div>}
        {orientation && <div id="application-orientation" tabIndex={-1} className={styles.panel}>{orientation}</div>}
        {!draft && questions}
        {training && <div id="application-training" tabIndex={-1} className={styles.panel}>{training}{earningGoal}</div>}
        {!training && earningGoal}
        {draft && journey && <Disclosure title="Application timeline">{journey}</Disclosure>}
        <Disclosure id="application-recruitment" title="Interviews and offers" defaultOpen={["INTERVIEW","OFFER","OFFER_ACCEPTED"].includes(detail.status)}>{recruitment}</Disclosure>
        {appeal}
      </div>
      <aside className={styles.aside} aria-label="Application information">
        <section className={styles.panel}><h2><FileText size={18} aria-hidden="true"/>Application details</h2>
          <dl className={styles.details}>
            {detail.applicationId && <div><dt>Application ID</dt><dd>{detail.applicationId}</dd></div>}
            <div><dt>Candidate</dt><dd>{detail.candidateName}</dd></div>
            <div><dt>Submitted</dt><dd>{detail.submittedAt ? <ApplicationDate date={detail.submittedAt}/> : "Not submitted"}</dd></div>
            <div><dt>Eligibility</dt><dd>{label(detail.eligibilityStatus)}</dd></div>
            <div><dt>Screening</dt><dd>{label(detail.screeningStatus)}</dd></div>
          </dl>
        </section>
        {profile}
        <Disclosure title="Opportunity terms" icon={<BriefcaseBusiness size={17} aria-hidden="true"/>}><OpportunityDisclosure disclosure={detail.disclosure}/></Disclosure>
        {withdrawal && <div className={styles.withdraw}>{withdrawal}</div>}
      </aside>
    </div>
  </div>;
}

export function ApplicantError({ title, message, destination, action }: { title: string; message: string; destination: string; action: string }) {
  return <section className={styles.page}><header className={styles.heading}><h1>{title}</h1></header>
    <Feedback tone="danger">{message}</Feedback><Anchor className={styles.back} href={destination}>{action}<ArrowRight size={16} aria-hidden="true"/></Anchor></section>;
}
