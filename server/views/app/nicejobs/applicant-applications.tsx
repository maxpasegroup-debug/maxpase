import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Building2, FileText, Search } from "lucide-react";
import type { applicationService } from "@server/services/nicejobs/applications";
import { applicationStates } from "@server/services/nicejobs/application-configuration";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { ApplicationFragment } from "@client/app/app/nicejobs/application-fragment";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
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
type Detail = Page<typeof applicationService.detail>;
type Href = (changes: Record<string, string | undefined>) => string;
type Query = Record<string, string | string[] | undefined>;

function label(value: string) {
  const words = value.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function applicationStatusLabel(value: string) {
  return value === "ORIENTATION_INVITED" ? "Invited to orientation" : label(value);
}

function Status({ value }: { value: string }) {
  return <span className={styles.status} data-state={value}>{applicationStatusLabel(value)}</span>;
}

function ApplicationDate({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{date.toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  })} UTC</time>;
}

function ApplicationCard({ row, url }: { row: Application; url: string }) {
  const date = row.submittedAt ?? row.updatedAt;
  return <article className={styles.applicationRow}>
    <div className={styles.applicationSummary}>
      <div className={styles.applicationTitle}>
        <h3><Anchor className={styles.titleLink} href={url}>{row.title}</Anchor></h3>
        <Status value={row.status}/>
      </div>
      <p className={styles.employer}><Building2 size={15} aria-hidden="true"/><span>{row.company}{row.division && <> · {row.division}</>}</span></p>
      <p className={styles.nextStep}><strong>Next step</strong> {row.nextStep}</p>
      {(row.applicationId || date) && <div className={styles.applicationMeta}>
        {row.applicationId && <span>Application ID <b>{row.applicationId}</b></span>}
        {date && <span>{row.submittedAt ? "Submitted" : "Updated"} <ApplicationDate date={date}/></span>}
      </div>}
    </div>
    <span className={styles.rowAction} aria-hidden="true">{row.status === "DRAFT" ? "Continue draft" : "View application"}<ArrowRight size={16}/></span>
  </article>;
}

export function ApplicantList({ base, query, href, applications, navigation }: {
  base: string; query: Query; href: Href; navigation: ReactNode;
  applications: Page<typeof applicationService.list>;
}) {
  const search = typeof query.search === "string" ? query.search : "";
  const status = typeof query.status === "string" ? query.status : "";
  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;
  const next = applications.nextCursor;
  const count = applications.records.length;
  const filtered = Boolean(search || status || query.versionId || query.divisionId || query.interviewFrom || query.interviewTo);
  const showFilters = Boolean(count || filtered || cursor || next);
  const pageQualifier = next || cursor ? " on this page" : "";
  const listView = "my-applications";
  const reset = href({ view: listView, cursor: undefined, versionId: undefined, divisionId: undefined,
    search: undefined, status: undefined, interviewFrom: undefined, interviewTo: undefined });
  return <div className={styles.page + " " + styles.listPage}>
    <header className={styles.heading}>
      <div><h1>My applications</h1></div>
      {navigation}
    </header>
    {showFilters && <Form action={base} method="get" role="search" aria-label="Find my applications" className={styles.filters} key={JSON.stringify([search,status,query.versionId])}>
      <WorkspaceReturnFields query={query}/><HiddenField name="view" value={listView}/>
      {["versionId","divisionId","companyId","interviewFrom","interviewTo"].map(key => typeof query[key] === "string" && <HiddenField key={key} name={key} value={query[key]}/>)}
      <div className={styles.applicationFilterFields}>
        <TextField name="search" type="search" label="Application ID" defaultValue={search}
          placeholder="e.g. NJ-2026-000004"
          maxLength={120} startContent={<Search size={17} aria-hidden="true"/>}/>
        <ChoiceField name="status" label="Application status" defaultValue={status}
          options={[{ value: "", label: "All statuses" }, ...applicationStates.map(value => ({ value, label: applicationStatusLabel(value) }))]}/>
        <div className={styles.actions}><Button type="submit" color="primary">Search</Button>{filtered && <Anchor href={reset}>Clear filters</Anchor>}</div>
      </div>
    </Form>}
    {count ? <section aria-labelledby="application-results">
      <div className={cards.sectionHeading}><h2 id="application-results">{count} {filtered ? "matching " : ""}{count === 1 ? "application" : "applications"}{pageQualifier}</h2></div>
      <div className={styles.applicationList}>
        {applications.records.map(row => <ApplicationCard key={row.reference} row={row} url={href({ view: "my-applications", reference: row.reference, cursor })}/>)}
      </div>
    </section> : <section className={styles.empty}>
      <span className={cards.brandIcon}><FileText aria-hidden="true"/></span>
      <h2>{next || cursor ? "No results on this page" : filtered ? "No matching results" : "No applications yet"}</h2>
      <p>{next ? "Continue to the next page to see more results." : cursor ? "Return to the first page to see earlier results." : filtered ? "Try a different search or clear your filters." : "Choose an available job to start your first application."}</p>
      {!filtered && !cursor && <Anchor href={href({ view: "apply" })}>Browse available jobs <ArrowRight size={16} aria-hidden="true"/></Anchor>}
    </section>}
    {(cursor || next) && <nav className={styles.actions} aria-label="Results pages">
      {cursor && <Anchor href={href({ view: listView, cursor: undefined })}>First page</Anchor>}
      {next && <Anchor href={href({ view: listView, cursor: next })}>Next page <ArrowRight size={16} aria-hidden="true"/></Anchor>}
    </nav>}
  </div>;
}

export type ApplicationTask = "questions" | "orientation" | "recruitment" | "training";

export function ApplicantDetail({ detail, materials, back, nextStep, task, questions, journey, profile, orientation, recruitment, appeal, withdrawal, training, earningGoal, navigation }: {
  detail: Detail; materials: ReactNode; back: string; nextStep: string; task?: ApplicationTask; navigation: ReactNode;
  questions: ReactNode; journey: ReactNode; profile: ReactNode; orientation: ReactNode; recruitment: ReactNode;
  appeal: ReactNode; withdrawal: ReactNode; training: ReactNode; earningGoal: ReactNode;
}) {
  const sections: Record<ApplicationTask, { title: string; body: ReactNode }> = {
    questions: { title: "Application questions", body: questions },
    orientation: { title: "Orientation and policies", body: orientation },
    recruitment: { title: "Interviews and offers", body: recruitment },
    training: { title: "Training enrollment", body: training },
  };
  const otherTasks = (Object.keys(sections) as ApplicationTask[]).filter(key => key !== task && sections[key].body);
  const showJourney = journey && !task && detail.status !== "DRAFT";

  return <div className={styles.page + " " + styles.recordPage}>
    <ApplicationFragment reference={detail.reference}/>
    <header className={styles.recordHeading}>
      <Anchor className={styles.back} href={back}><ArrowLeft size={16} aria-hidden="true"/>My applications</Anchor>
      <div className={styles.recordTitle}><h1>{detail.title}</h1><Status value={detail.status}/></div>
      <p className={styles.employer}><Building2 size={16} aria-hidden="true"/><span>{detail.company}{detail.division && <> · {detail.division}</>}</span></p>
    </header>

    <section id={task ? "application-" + task : undefined} tabIndex={task ? -1 : undefined}
      className={styles.currentTask} aria-labelledby="current-application-step">
      <header className={styles.taskHeading}>
        <h2 id="current-application-step">{nextStep}</h2>
        {detail.status === "ORIENTATION_INVITED" && task === "orientation" && <p className={styles.note}>This is part of your application. A hiring decision comes after review.</p>}
        {detail.candidateMessage && <p className={styles.reviewer}><strong>Reviewer message</strong>{detail.candidateMessage}</p>}
      </header>
      {task && <div className={styles.taskBody} role={task === "orientation" ? undefined : "group"} aria-label={task === "orientation" ? undefined : sections[task].title}>{sections[task].body}</div>}
    </section>
    {materials}
    {earningGoal}
    {showJourney && <div className={styles.panel}>{journey}</div>}


    <section className={styles.referenceGroup} aria-label="Application information">
      <NativeDisclosure title="Application details">
        <dl className={styles.details}>
          {detail.applicationId && <div><dt>Application ID</dt><dd>{detail.applicationId}</dd></div>}
          <div><dt>Candidate</dt><dd>{detail.candidateName}</dd></div>
          {detail.submittedAt && <div><dt>Submitted</dt><dd><ApplicationDate date={detail.submittedAt}/></dd></div>}
          {detail.eligibilityStatus !== "NOT_CONFIGURED" && <div><dt>Eligibility</dt><dd>{label(detail.eligibilityStatus)}</dd></div>}
          {detail.screeningStatus !== "NOT_CONFIGURED" && <div><dt>Screening</dt><dd>{label(detail.screeningStatus)}</dd></div>}
        </dl>
      </NativeDisclosure>
      {journey && !showJourney && <NativeDisclosure title="Application timeline">{journey}</NativeDisclosure>}
      {profile}
      {otherTasks.map(key => <NativeDisclosure key={key} title={sections[key].title}>
        <div id={"application-" + key} tabIndex={-1}>{sections[key].body}</div>
      </NativeDisclosure>)}
      <NativeDisclosure title="Opportunity terms"><OpportunityDisclosure disclosure={detail.disclosure}/></NativeDisclosure>
      {(appeal || withdrawal) && <NativeDisclosure title="Manage application">
        {appeal}{withdrawal && <div className={styles.withdraw}>{withdrawal}</div>}
      </NativeDisclosure>}
    </section>
    {navigation}
  </div>;
}

export function ApplicantError({ title, message, destination, action }: { title: string; message: string; destination: string; action: string }) {
  return <section className={styles.page}><header className={styles.heading}><h1>{title}</h1></header>
    <Feedback tone="danger">{message}</Feedback><Anchor className={styles.back} href={destination}>{action}<ArrowRight size={16} aria-hidden="true"/></Anchor></section>;
}
