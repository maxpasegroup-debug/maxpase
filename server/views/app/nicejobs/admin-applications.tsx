import { ArrowRight, Building2, ChevronDown, Files, Search, SlidersHorizontal } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { NativeSelect, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { participantInitials } from "@client/lib/participant-language";
import { applicationStates } from "@server/services/nicejobs/application-configuration";
import type { applicationService } from "@server/services/nicejobs/applications";
import { adminApplicationAction } from "@server/services/nicejobs/admin-application-action";
import { applicationStatusLabel } from "./applicant-applications";
import styles from "@client/app/app/nicejobs/admin-applications.module.css";

type Page = Awaited<ReturnType<typeof applicationService.list>>;
type Options = Awaited<ReturnType<typeof applicationService.options>>;
type Query = Record<string, string | string[] | undefined>;
type Href = (changes: Record<string, string | undefined>) => string;

const submissionDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function AdminApplications({ base, query, href, applications, options }: {
  base: string; query: Query; href: Href; applications: Page; options: Options;
}) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] : "";
  const advancedKeys = ["divisionId", "versionId", "interviewFrom", "interviewTo"];
  const advanced = advancedKeys.filter(key => value(key)).length;
  const filtered = Boolean(value("search") || value("status") || advanced);
  const cursor = value("cursor");
  const clearHref = href({ search: undefined, status: undefined, divisionId: undefined, versionId: undefined,
    interviewFrom: undefined, interviewTo: undefined, cursor: undefined });


  return <section className={styles.page} aria-labelledby="applications-title">
    <header className={styles.heading}>
      <div><h1 id="applications-title">Applications and offers</h1>
        <p><Building2 size={16} aria-hidden="true"/>{options.company.name}</p></div>
    </header>

    <div className={styles.panel}>
      <Form key={JSON.stringify([value("search"), value("status"), ...advancedKeys.map(value)])}
        className={styles.filters} method="get" action={base} role="search" aria-label="Find applications">
        <WorkspaceReturnFields query={query}/>
        <HiddenField name="view" value="applications"/>
        <HiddenField name="companyId" value={options.company.id}/>
        <TextField className={styles.search} type="search" name="search" label="Find applications"
          placeholder="Name or application ID" maxLength={120} defaultValue={value("search")}
          startContent={<Search size={17} aria-hidden="true"/>}/>
        <label className={styles.statusField}>Status
          <NativeSelect name="status" defaultValue={value("status")}>
            <option value="">All statuses</option>
            {applicationStates.map(status => <option key={status} value={status}>{applicationStatusLabel(status)}</option>)}
          </NativeSelect>
        </label>
        <details className={styles.more} open={advanced > 0}>
          <summary><SlidersHorizontal size={16} aria-hidden="true"/>More filters{advanced > 0 && <span>({advanced})</span>}<ChevronDown size={15} aria-hidden="true"/></summary>
          <div className={styles.extraFields}>
            <label>Division<NativeSelect name="divisionId" defaultValue={value("divisionId")}>
              <option value="">All divisions</option>{options.divisions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect></label>
            <label>Job version<NativeSelect name="versionId" defaultValue={value("versionId")}>
              <option value="">All job versions</option>{options.versions.map(v => <option key={v.id} value={v.id}>{v.title} · v{v.number}</option>)}
            </NativeSelect></label>
            <TextField name="interviewFrom" type="date" label="Interview from (UTC)" defaultValue={value("interviewFrom")}/>
            <TextField name="interviewTo" type="date" label="Interview to (UTC)" defaultValue={value("interviewTo")}/>
          </div>
        </details>
        <Button type="submit" color="primary" className={styles.submit}>Apply filters</Button>
        {filtered && <Anchor className={styles.clear} href={clearHref}>Clear filters</Anchor>}
      </Form>

      <section className={styles.results} aria-labelledby="application-results-title">
        <div className={styles.resultHeading}>
          <h2 id="application-results-title">Applications</h2>
          <span>{applications.records.length}{cursor || applications.nextCursor ? " on this page" : ""}</span>
        </div>
        {applications.records.length > 0 ? <ul className={styles.list}>{applications.records.map(row => {
          const candidate = "candidate" in row ? String(row.candidate) : "";
          const next = adminApplicationAction(row, "adminFacts" in row ? row.adminFacts : undefined);
          return <li className={styles.row} key={row.reference}>
            <div className={styles.identity}>
              <span className={styles.avatar} aria-hidden="true">{participantInitials(candidate)}</span>
              <div><h3>{candidate || "Applicant"}</h3><span className={styles.meta}>{row.applicationId ?? (row.status === "DRAFT" ? "Draft application" : "Application")}</span></div>
            </div>
            <div className={styles.role}><strong>{row.title}</strong><span className={styles.meta}>{row.company} · {row.division}</span>
              {row.submittedAt && <span className={styles.meta}>Submitted <time dateTime={row.submittedAt.toISOString()}>{submissionDate.format(row.submittedAt)}</time></span>}</div>
            <div className={styles.stage}>
              <span className={styles.badge} data-state={row.status}>{applicationStatusLabel(row.status)}</span>
              <span className={styles.owner}>{next.owner ? `Next to act · ${next.owner}` : "No action needed"}</span>
              <span className={styles.meta}>{next.instruction}</span>
            </div>
            <Anchor className={styles.open} href={href({ reference: row.reference, cursor: cursor || undefined })}
              aria-label={`View application for ${candidate || "applicant"}, ${row.title}`}>View application <ArrowRight size={16} aria-hidden="true"/></Anchor>
          </li>;
        })}</ul> : <div className={styles.empty}>
          <Files size={26} aria-hidden="true"/>
          <h3>{cursor ? "No more applications" : filtered ? "No matching applications" : "No applications yet"}</h3>
          <p>{cursor ? "Return to the first page to see earlier applications." : filtered ? "Try another candidate name, application ID, or status." : "Applications for jobs in this workspace will appear here."}</p>
        </div>}
        {(cursor || applications.nextCursor) && <nav className={styles.pagination} aria-label="Application result pages">
          {cursor && <Anchor href={href({ cursor: undefined })}>First page</Anchor>}
          {applications.nextCursor && <Anchor href={href({ cursor: applications.nextCursor })}>Next page <ArrowRight size={16} aria-hidden="true"/></Anchor>}
        </nav>}
      </section>
    </div>
  </section>;
}
