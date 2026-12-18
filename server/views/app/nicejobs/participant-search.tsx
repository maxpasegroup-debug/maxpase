import type { ReactNode } from "react";
import { BookOpen, BriefcaseBusiness, FolderOpen, type LucideIcon } from "lucide-react";
import { Link, Anchor } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { DiscoveryFilters, DiscoveryPage, ResultLink } from "./discovery-layout";
import { knowledgeDetailHref } from "./participant-knowledge";
import { opportunityHref } from "./opportunity-browse";
import styles from "@client/app/app/nicejobs/workspace-discovery.module.css";
import ui from "@client/app/app/nicejobs/overview.module.css";

export function SearchPage({ base, search, children }: { base: string; search: string; children?: ReactNode }) {
  return <DiscoveryPage title="Search" context="Find job levels, training and resources in your workspace.">
    <section className={ui.card}><DiscoveryFilters key={search} base={base} view="search" label="Search your workspace" search={search}
      clearHref={search ? opportunityHref(base,"search") : undefined}/>
      {search.trim().length > 120 && <Feedback tone="warning">Enter up to 120 characters.</Feedback>}</section>
    {children && <section aria-label="Search results"><div className={styles.groupTitle}><h2>Results for “{search.trim()}”</h2></div><div className={styles.groups}>{children}</div></section>}
  </DiscoveryPage>;
}

type Result = { id: string; title: string; description?: string | null; href: string };
export function SearchGroup({ title, icon: Icon, rows, status, empty, retry, more }: {
  title: string; icon: LucideIcon; rows: Result[]; status: string; empty: string; retry?: string; more?: string;
}) {
  return <section className={ui.card}><div className={styles.groupTitle}><Icon size={18} aria-hidden="true"/><h3>{title}</h3>
    {status === "AVAILABLE" && <span aria-label={rows.length + " results on this page"}>{rows.length}</span>}</div>
    {status === "UNAVAILABLE" ? <Feedback tone="warning">These records could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>
      : status === "UNAUTHORIZED" ? <p>These records are unavailable for this account.</p>
      : rows.length ? <ul className={styles.list}>{rows.map(row => <ResultLink key={row.id} {...row}/>)}</ul> : <p>{empty}</p>}
    {more && <Link href={more}>All matching {title.toLowerCase().replace(/^my /,"")}</Link>}
  </section>;
}

export async function ParticipantSearch({ base, userId, worker, search }: { base: string; userId: string; worker: boolean; search: string }) {
  const results = await participantDashboard.search(userId, worker, search);
  const term = search.trim();
  const more = (view: string) => opportunityHref(base, view, {search:term});
  const retry = more("search");
  return <SearchPage base={base} search={search}>{results && <>
    <SearchGroup title="Job levels" icon={BriefcaseBusiness} status={results.jobs.status} retry={retry} empty="No published jobs match."
      rows={(results.jobs.data?.records ?? []).flatMap(r => (r.roles?.length ? r.roles : [null]).map(role => ({
        id: role?.id ?? r.id, title: role?.title ?? r.title, description: r.disclosure?.legalEmployer ?? r.company,
        href: opportunityHref(base, "level-details", { versionId: r.id, ...(role && { postingRoleId: role.id }), search: term }),
      })))}
      more={results.jobs.data?.nextCursor ? more("journey-map") : undefined}/>
    <SearchGroup title="Job lessons" icon={BookOpen} status={results.learning.status} retry={retry} empty="No assigned training matches."
      rows={(results.learning.data?.records ?? []).map(r => ({ id:r.id, title:r.title, description:r.status.replaceAll("_"," "), href:opportunityHref(base,"level-details",{reference:r.reference,tool:"lessons"}) }))}
      more={results.learning.data?.nextCursor ? more("journey-map") : undefined}/>
    <SearchGroup title="My resources" icon={FolderOpen} status={results.resources?.status ?? "INACTIVE"} retry={retry}
      empty={results.resources ? "No resources match." : "Find marketing materials in an unlocked job’s Marketing Kit."}
      rows={(results.resources?.data?.records ?? []).map(r => ({id:r.id,title:r.title,description:r.summary,href:knowledgeDetailHref(base,{view:"search",search:term},r.id,"RESOURCE")}))}
      more={results.resources?.data?.nextCursor ? more("worker-resources") : undefined}/>
  </>}</SearchPage>;
}
