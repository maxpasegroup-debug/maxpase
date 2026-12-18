import { journeyJobKey } from "@client/lib/journey-job-placement";
import { PostingMaterials } from "./posting-materials";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import type { ReactNode } from "react";
import { ArrowRight, BriefcaseBusiness, Building2, Check, CircleAlert, ClipboardCheck, FileText, FolderCog, History, LayoutList, LockKeyhole, PencilLine, ScrollText } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { storedConfiguration } from "@server/services/nicejobs/programme-checklist";
import { OpportunityDisclosure, PostingJobs } from "@client/app/app/nicejobs/opportunity-disclosure";
import { candidateDisclosure } from "@server/services/nicejobs/applications";
import { configurationSections } from "@server/services/nicejobs/input";
import type { niceJobsService } from "@server/services/nicejobs/service";
import { TemplateStatus } from "./job-template-library";
import styles from "@client/app/app/nicejobs/job-template-details.module.css";

type Detail = Awaited<ReturnType<typeof niceJobsService.detail>>;
type Section = "overview" | "setup" | "publication";
type SectionHref = (section: Section, editor?: string) => string;
const navigation = [
  { key: "overview", label: "Overview", Icon: LayoutList },
  { key: "setup", label: "Setup", Icon: FolderCog },
  { key: "publication", label: "Publication", Icon: ClipboardCheck },
] as const;
const dates = new Intl.DateTimeFormat("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
const sections = {
  eligibility: "Eligibility", application: "Application form", screening: "Screening", interview: "Interview",
  management: "Management review", offer: "Offer", orientation: "Orientation", ojt: "On-the-job training",
  readiness: "Readiness assessment", sop: "Standard operating procedures", dailyWork: "Daily work", kpi: "Performance indicators",
  reporting: "Reporting", incentive: "Incentives", pip: "Performance improvement", exitDisciplinary: "Exit and disciplinary process", opportunity: "Opportunity terms",
} satisfies Record<typeof configurationSections[number], string>;

function postingIssues(detail: Detail) {
  return detail.setup.required || detail.version.template.visibility === "PUBLIC" || candidateDisclosure(detail.version.configuration)
    ? detail.publicationIssues : [];
}

function ConfigurationSummary({ configuration }: { configuration: string | null }) {
  let saved: Record<string, {reference?: string} | null> = {};
  try { saved = JSON.parse(configuration ?? "{}") ?? {}; }
  catch { return <p>The configuration summary for this version could not be read.</p>; }
  return <dl className={styles.configList}>
    {configurationSections.filter(key => !["application", "screening", "interview", "management", "offer"].includes(key)).map(key => <div key={key}><dt>{sections[key]}</dt>
      <dd className={saved[key] ? styles.configured : undefined}>{saved[key] ? <><Check size={14} aria-hidden="true"/>{saved[key]?.reference || "Configured"}</> : "Not set"}</dd>
    </div>)}
  </dl>;
}

function PublicationChecklist({ detail, targets, sectionHref }: {detail: Detail; targets: string[]; sectionHref: SectionHref}) {
  const {version, setup} = detail;
  if (!setup.required) {
    const hasTerms = Boolean(candidateDisclosure(version.configuration));
    const issues = postingIssues(detail);
    return <section className={styles.card}><h2><ClipboardCheck/>Publication requirements</h2>
      {issues.length ? <ul className={styles.issues}>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> :
        <p>{version.template.visibility === "INTERNAL" && !hasTerms
          ? "This internal job has no programme checklist." : "All required publication details are recorded."}</p>}
      {issues.length > 0 && targets.includes("opportunity-setup") &&
        <Anchor className={styles.inlineLink} href={sectionHref("setup", "opportunity-setup")}>Edit employer and opportunity terms <ArrowRight size={14}/></Anchor>}
    </section>;
  }
  const complete = setup.items.filter(item => !item.issues.length).length;
  return <section className={styles.card}><h2><ClipboardCheck/>Publication checklist</h2>
    <label className={styles.progress}>{complete} of {setup.items.length} checks complete
      <progress value={complete} max={setup.items.length || 1}/></label>
    <ul className={styles.checklist}>{setup.items.map(item => <li key={item.key}>
      <span className={item.issues.length ? styles.pending : styles.done} aria-label={item.issues.length ? "Requires attention" : "Complete"} role="img">
        {item.issues.length ? <CircleAlert size={16}/> : <Check size={16}/>}
      </span>
      <div><strong>{item.title}</strong>
        {item.issues.length > 0 && <ul className={styles.issues}>{item.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
        {targets.includes(item.target) && <Anchor className={styles.inlineLink} href={sectionHref("setup", item.target)}>Review settings <ArrowRight size={14}/></Anchor>}
      </div>
    </li>)}</ul>
  </section>;
}

export function JobTemplateDetails({detail, base, tools, section, backHref, versionsHref, sectionHref, editors, actions, targets, canEdit, editAction, library}: {
  tools?: { controls: ReactNode; panel?: ReactNode; jobKey?: string };
  detail: Detail; base: string; section: Section; backHref: string; versionsHref: string; sectionHref: SectionHref;
  editors: ReactNode; actions: ReactNode; targets: string[]; canEdit: boolean; editAction?: ReactNode; library?: Awaited<ReturnType<typeof niceJobsService.postingPreviews>>;
}) {
  const job = detail.version;
  const posting = storedConfiguration(job.configuration)?.posting;
  const disclosure = candidateDisclosure(job.configuration);
  const engagement = job.engagement === "NOT_CONFIRMED" ? "Pending confirmation" : job.engagement === "PART_TIME_INCENTIVE"
    ? "Part-time / incentive-based" : job.engagement.toLowerCase().replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
  const history = [
    {label: "Created", date: job.createdAt},
    ...(job.publishedAt ? [{label: "Published", date: job.publishedAt}] : []),
    {label: "Last updated", date: job.updatedAt},
  ];
  return <div className={styles.page}>
    <AdminNavLink back href={backHref}>Back to job postings</AdminNavLink>
    <header className={styles.hero}>
      <div className={styles.identity}>
        <span className={styles.jobIcon}><BriefcaseBusiness size={28} strokeWidth={1.65} aria-hidden="true"/></span>
        <div className={styles.titleBlock}>
          <div className={styles.meta}><span>{job.template.code}</span><span>Version {job.number}</span><TemplateStatus job={job}/></div>
          <h1>{job.title}</h1>
          <p className={styles.company}><Building2 size={15} aria-hidden="true"/>{posting?.companyName || job.template.company.name}</p>
        </div>
        {editAction}
        {canEdit && section !== "setup" && <Anchor className={styles.edit} href={sectionHref("setup", "job-basics")}><PencilLine size={16}/> Edit draft</Anchor>}
      </div>
      <AdminTabNav aria-label="Job version sections" className={styles.nav}>{navigation.map(({key,label,Icon}) =>
        <Anchor key={key} href={sectionHref(key)} aria-current={!tools?.panel && section === key ? "page" : undefined}><Icon size={16}/>{label}</Anchor>)}</AdminTabNav>
    </header>
    {tools?.controls}
    {tools?.panel ?? <div className={styles.layout}>
      <div className={styles.main}>
        {section === "overview" && <>
          <section className={styles.card}><h2><FileText/>Role overview</h2>
            <p className={styles.description}>{job.description || "No job description has been added."}</p>
            <dl className={styles.facts}>
              <div><dt>Business areas</dt><dd>{job.areas.map(area => area.division.name).join(" / ")}</dd></div>
              <div><dt>Engagement</dt><dd>{engagement}</dd></div>
              {job.context && <div><dt>Department or context</dt><dd>{job.context}</dd></div>}
            </dl>
          </section>
          {posting?.roles?.filter(role => role.resources?.length && (!tools?.jobKey || tools.jobKey === journeyJobKey(job.template.code, role.id))).map(role => <div key={role.id} className={styles.card}>
            <PostingMaterials library={library} title={role.title} resources={role.resources!} base={base} access={{jobVersion:job.id, role:role.id}}/></div>)}
          <section className={styles.card}><h2><ScrollText/>Opportunity terms</h2><div className={styles.terms}>{!disclosure && posting?.roles && <PostingJobs companyName={posting.companyName} programmeDuration={posting.programmeDuration} roles={posting.roles}/>}<OpportunityDisclosure disclosure={disclosure}/></div></section>
        </>}
        {section === "setup" && <>
          {editors && <section className={styles.card} id="job-setup" aria-label="Edit posting">{editors}</section>}
          <NativeDisclosure id="saved-settings" title="Saved settings" defaultOpen={!editors}><ConfigurationSummary configuration={job.configuration}/></NativeDisclosure>
        </>}
        {section === "publication" && <PublicationChecklist detail={detail} targets={targets} sectionHref={sectionHref}/>}
      </div>
      <aside className={styles.side} aria-label="Version information">
        {section === "setup" && editors && <section className={styles.card}>
          <h2><ClipboardCheck/>Before publishing</h2>
          <p>{postingIssues(detail)[0] ?? "The required posting details are complete."}</p>
          <Anchor className={styles.versionLink} href={sectionHref("publication")}>Review publication <ArrowRight size={15}/></Anchor>
        </section>}
        {section === "publication" && <section className={styles.card} id="job-publication"><h2><ClipboardCheck/>Publication actions</h2>
          {actions ? <div className={styles.editors}>{actions}</div> : <p className={styles.quiet}><LockKeyhole size={16}/>
            {job.template.status === "ARCHIVED" ? "This job is archived." : "No publication actions are available to your account for this version."}</p>}
        </section>}
        <section className={styles.card}><h2><History/>Version record</h2>
          <dl className={styles.record}><div><dt>Audience</dt><dd>{job.template.visibility === "PUBLIC" ? "Public when published" : "Internal"}</dd></div>
            {history.map(({label,date}) => <div key={label}><dt>{label}</dt><dd><time dateTime={date.toISOString()}>{dates.format(date)}</time></dd></div>)}
          </dl>
          <Anchor className={styles.versionLink} href={versionsHref}>View all versions <ArrowRight size={15}/></Anchor>
        </section>
      </aside>
    </div>}
  </div>;
}
