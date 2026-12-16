import type { ReactNode } from "react";
import { participantWorkspaceHref } from "@client/lib/job-application-navigation";
import { ArrowRight, Search, type LucideIcon } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import styles from "@client/app/app/nicejobs/explore-opportunities.module.css";

type Query = Record<string, string | string[] | undefined>;

export function browseContext(query: Query) {
  const params: Record<string, string> = {};
  for (const key of ["search", "divisionId", "cursor"]) {
    const value = query[key];
    if (typeof value === "string" && value.trim()) params[key] = value.trim();
  }
  return params;
}

export function opportunityHref(base: string, view: string, values: Record<string, string> = {}) {
  return participantWorkspaceHref(base, new URLSearchParams({ view, ...values }));
}

export function ExploreHeading() {
  return <header className={styles.heading}><h1>Opportunities</h1>
    <p>Find a role and review its requirements, training and terms.</p></header>;
}

export function OpportunitySearch({ base, search, divisionId, divisions }: {
  base: string; search: string; divisionId?: string; divisions?: { id: string; name: string }[];
}) {
  return <Form action={base} method="get" role="search" className={styles.filters} key={JSON.stringify([search, divisionId])}>
    <HiddenField name="view" value="opportunities"/>
    <div className={styles.field}><label htmlFor="opportunity-search">Search job titles</label>
      <TextField id="opportunity-search" startContent={<Search size={17} aria-hidden="true"/>} name="search"
        type="search" maxLength={120} defaultValue={search} placeholder="Search by title" aria-label="Search job titles"/></div>
    {divisions && <div className={styles.field}><span>Area</span><ChoiceField name="divisionId" defaultValue={divisionId ?? ""} aria-label="Area"
      options={[{ value: "", label: "All areas" }, ...divisions.map(division => ({ value: division.id, label: division.name }))]}/></div>}
    <div className={styles.filterActions}><Button type="submit" color="primary">Show jobs</Button>
      {(search || divisionId) && <Link className={styles.clear} href={opportunityHref(base, "opportunities")}>Clear filters</Link>}</div>
  </Form>;
}

export function RoleListing({ title, brand, icon: Icon, status, available, summary, facts, detailsHref, trainingHref, children }: {
  title: string; brand: string; icon: LucideIcon; status: string; available: boolean; summary?: string | null; facts: ReactNode;
  detailsHref: string; trainingHref?: string | null; children?: ReactNode;
}) {
  return <article className={styles.job}>
    <div className={styles.cardTop}><div className={styles.brand}><span className={styles.brandIcon}><Icon size={19} aria-hidden="true"/></span>{brand}</div>
      <span className={styles.eligibility} data-available={available}>{status}</span></div>
    <h3>{title}</h3>{summary && <p className={styles.summary}>{summary}</p>}
    <dl className={styles.facts}>{facts}</dl>
    <div className={styles.cardActions}>
      {trainingHref && <Link className={styles.details} href={trainingHref} aria-label={`Open training jobs for ${title}`}>Open training jobs <ArrowRight size={16} aria-hidden="true"/></Link>}
      <Link className={trainingHref ? styles.clear : styles.details} href={detailsHref} aria-label={`View details for ${title}`}>View details <ArrowRight size={16} aria-hidden="true"/></Link>
    </div>{children}
  </article>;
}
