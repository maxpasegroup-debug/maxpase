import { ChoiceField } from "@client/components/ui/choice-field";
import { DiscoveryFilters, DiscoveryPage, ResultLink } from "./discovery-layout";
import styles from "@client/app/app/nicejobs/workspace-discovery.module.css";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { JobMaterialDetail, PostingMaterials } from "./posting-materials";
import { applicationService } from "@server/services/nicejobs/applications";
import { knowledgeService } from "@server/services/nicejobs/knowledge";
import { resourceKinds } from "@server/services/nicejobs/knowledge-input";
import { linkUrl, referralService } from "@server/services/nicejobs/referrals";
import type { OverviewPageProps } from "./overview-types";
import ui from "@client/app/app/nicejobs/overview.module.css";
import { knowledgeDetailHref } from "./participant-knowledge";
import { PbaDemoShare } from "./pba-demo";

export async function ShareResources({userId, base, query, realm}:OverviewPageProps) {
  if (typeof query.application === "string" && typeof query.material === "string") {
    return JobMaterialDetail({ userId, base, view: "share-resources", application: query.application, material: query.material });
  }
  const search=typeof query.search==="string"?query.search.trim().slice(0,120):"";
  const category=resourceKinds.find(r=>r===query.category);
  const cursor=typeof query.cursor==="string"?query.cursor.slice(0,120):undefined;
  const href=(fields:Record<string,string>={})=>base+"?"+new URLSearchParams({view:"share-resources",...fields});
  const [choices, jobMaterials] = await Promise.all([dashboardRead(() => referralService.assignments(userId)),
    dashboardRead(() => applicationService.jobResources(userId))]);
  const assignments = choices.data ?? [];
  const selected = typeof query.assignmentId === "string"
    ? assignments.find(row => row.id === query.assignmentId) : assignments[0];
  const assignmentFields: Record<string, string> = selected ? { assignmentId: selected.id } : {};
  const filterFields = { ...assignmentFields, ...(search && { search }), ...(category && { category }) };
  const [library,referral] = selected ? await Promise.all([
    dashboardRead(() => knowledgeService.list(userId,{assignmentId:selected.id,kind:"RESOURCE",management:false,search,
      ...(category ? {resourceType:category} : {}),...(cursor ? {after:cursor} : {}),limit:20})),
    dashboardRead(() => referralService.own(userId,selected.id))
  ]) : [null,null];
  const ref=referral?.data, url=ref?.available && ref.link ? linkUrl(ref.link.destination,ref.link.token):null;
  const retry = href({ ...filterFields, ...(cursor && { cursor }), ...(typeof query.assignmentId === "string" && {assignmentId:query.assignmentId}) });
  return <DiscoveryPage title="Job materials" context="Find brochures, audio, links and other resources for your jobs.">
    {jobMaterials.data?.map(group => <div className={ui.card} key={group.reference}><PostingMaterials {...group} base={base} view="share-resources" access={{jobApplication:group.reference}}/></div>)}
    {jobMaterials.status === "AVAILABLE" && !jobMaterials.data?.length &&
      <section className={ui.card}><h2>Materials from your jobs</h2><p>Materials appear here when you accept a job that has files or links attached.</p></section>}
    {jobMaterials.status === "UNAVAILABLE" && <Feedback tone="warning">Job resources could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>}
    {choices.status === "UNAVAILABLE" && <Feedback tone="warning">Your assignments could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>}
    {assignments.length > 1 && <nav className={styles.tabs} aria-label="Resource opportunity">{assignments.map(a =>
      <Link key={a.id} href={href({assignmentId:a.id, ...(search && {search}), ...(category && {category})})} aria-current={a.id===selected?.id ? "page" : undefined}>{a.title}</Link>)}</nav>}
    <section className={ui.card}><h2>Resource library</h2>
      {selected && <p>{selected.title}</p>}
      {selected && <DiscoveryFilters base={base} view="share-resources" label="Find a resource" search={search} fields={assignmentFields}
        key={JSON.stringify(filterFields)} clearHref={search || category ? href(assignmentFields) : undefined}>
        <ChoiceField name="category" label="Category" defaultValue={category ?? ""} options={[{value:"",label:"All categories"},...resourceKinds.map(value=>({value,label:value==="PDF" ? value : value[0]+value.slice(1).toLowerCase().replaceAll("_"," ")}))]}/>
      </DiscoveryFilters>}
      {library?.status === "UNAVAILABLE" ? <Feedback tone="warning">Resources could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>
        : library?.status === "UNAUTHORIZED" || choices.status === "UNAUTHORIZED" ? <p>Resources are unavailable for this account.</p>
        : library?.data?.records.length ? <ul className={styles.list}>{library.data.records.map(row =>
          <ResultLink key={row.id} title={row.title} description={[row.resourceType?.replaceAll("_"," "),row.summary].filter(Boolean).join(" · ")}
            href={knowledgeDetailHref(base, {view:"share-resources", ...filterFields,cursor},row.id,"RESOURCE")}/>)}</ul>
        : !selected ? choices.status === "AVAILABLE" && (assignments.length ? <p>Select an available assignment. <Link href={href()}>Show my assignment</Link></p>
          : <p>Your resource library opens when you have an active assignment. <Link href={base+"?view=opportunities"}>Browse opportunities</Link></p>)
        : <p>{search || category ? "No resources match these filters." : "No resources have been published for this opportunity yet."}</p>}
      <div className={styles.actions}>
        {library?.data?.nextCursor && <Link href={href({...filterFields,cursor:library.data.nextCursor})}>More resources</Link>}
        {cursor && selected && <Link href={href(filterFields)}>First page</Link>}
        <Link href={base+"?view=training-resources"}>Open training</Link>
      </div>
    </section>
    <section className={ui.card}><h2>My referral link</h2>{url ? <><Anchor href={url} target="_blank" rel="noopener noreferrer">Open my referral link</Anchor>
      <ResourceShare label="Share my referral link" material={{title:"Opportunity information",text:"Here is the program information you requested.",url}}/></>
      : ref?.available ? <JobForm realm={realm} operation="referral-link" id={selected?.id} label="Create my referral link"/> :
      referral?.status==="UNAVAILABLE" ? <Feedback tone="warning">Referral details could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>
      : <p>A link is available when your active assignment has an approved referral destination.</p>}</section>
    {realm === "jobs" && !search && !category && <PbaDemoShare/>}
  </DiscoveryPage>;
}
