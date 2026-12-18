import { ReferralCard } from "@client/app/app/nicejobs/level-workflow-forms";
import flow from "@client/app/app/nicejobs/level-workflow.module.css";
import { levelLeads } from "@server/services/nicejobs/level-leads";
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

export async function ShareResources({userId, base, query, realm, jobTitle}:OverviewPageProps & {jobTitle?: string}) {
  const job = query.tool === "share-resources" && typeof query.job === "string" ? query.job : undefined;
  const reference = !job && typeof query.application === "string" ? query.application : undefined;
  const access = reference ?? (job ? { jobKey: job } : undefined);
  const materialSearch = job && typeof query.materialSearch === "string" ? query.materialSearch.trim().slice(0, 120) : "";
  const origin = { ...(materialSearch && { materialSearch }), ...(job && typeof query.format === "string" && { format: query.format.slice(0, 24) }) };
  if (access && typeof query.material === "string") {
    return JobMaterialDetail({ userId, base, view: "share-resources", application: access, material: query.material, job, origin });
  }
  const scoped = !!access;
  const search=typeof query.search==="string"?query.search.trim().slice(0,120):"";
  const category=resourceKinds.find(r=>r===query.category);
  const cursor=typeof query.cursor==="string"?query.cursor.slice(0,120):undefined;
  const jobFields: Record<string, string> = job ? {job,tool:"share-resources"} : {};
  const href=(fields:Record<string,string>={})=>base+"?"+new URLSearchParams({view:job ? "level-details" : "share-resources", ...jobFields, ...(reference && {application:reference}), ...fields});
  const [choices, jobMaterials, share] = await Promise.all([

    job && !query.assignmentId ? { status: "AVAILABLE" as const, data: [] } : dashboardRead(() => referralService.assignments(userId)),
    dashboardRead(() => access ? applicationService.jobResources(userId, access) : applicationService.jobResources(userId)),
    job ? dashboardRead(() => levelLeads.link(userId, job)) : null]);
  const groups = (jobMaterials.data ?? []).flatMap(group => {
    const resources = job ? group.resources.filter(item => item.category !== "Training material") : group.resources;
    return resources.length ? [{ ...group, resources }] : [];
  });
  const categoryOf = (item: typeof groups[number]["resources"][number]) => item.kind === "library" ? "Guides" :
    item.kind === "link" ? "Links" : item.mediaType === "IMAGE" ? "Images" : item.mediaType === "AUDIO" ? "Audio" :
    item.mediaType === "VIDEO" ? "Videos" : "Documents";
  const formats = [...new Set(groups.flatMap(group => group.resources.map(categoryOf)))];
  const format = formats.find(value => value === query.format);
  const matches = groups.flatMap(group => {
    const resources = group.resources.filter(item => (!format || categoryOf(item) === format) &&
      item.title.toLowerCase().includes(materialSearch.toLowerCase()));
    return resources.length ? [{ ...group, resources }] : [];
  });
  const assignments = choices.data ?? [];
  const selected = typeof query.assignmentId === "string"
    ? assignments.find(row => row.id === query.assignmentId) : scoped ? undefined : assignments[0];
  const assignmentFields: Record<string, string> = { ...jobFields, ...(selected && { assignmentId: selected.id }), ...(reference && { application: reference }) };
  const filterFields = { ...assignmentFields, ...(search && { search }), ...(category && { category }) };
  const [library,referral] = selected ? await Promise.all([
    dashboardRead(() => knowledgeService.list(userId,{assignmentId:selected.id,kind:"RESOURCE",management:false,search,
      ...(category ? {resourceType:category} : {}),...(cursor ? {after:cursor} : {}),limit:20})),
    dashboardRead(() => referralService.own(userId,selected.id))
  ]) : [null,null];
  const ref=referral?.data, url=ref?.available && ref.link ? linkUrl(ref.link.destination,ref.link.token):null;
  const retry = href({ ...filterFields, ...(cursor && { cursor }), ...(typeof query.assignmentId === "string" && {assignmentId:query.assignmentId}) });
  return <DiscoveryPage title={realm === "jobs" ? "Marketing Kit" : "Job materials"} context={job ? "Use these materials to introduce this job’s programme and follow up with leads." : "Find brochures, audio, links and other resources for your jobs."}>
    {job && share?.status === "AVAILABLE" && <ReferralCard jobKey={job} title={jobTitle ?? jobMaterials.data?.[0]?.title ?? "this programme"}
      path={base.startsWith("/sites/jobs/") ? "/sites/jobs" : ""} token={share.data?.token}/>}
    {job && share?.status === "UNAVAILABLE" && <Feedback>Referral links are temporarily unavailable. Refresh to try again.</Feedback>}
    {job && formats.length > 0 && <section className={flow.panel}><h2>Browse materials</h2>
      <DiscoveryFilters base={base} view="level-details" fields={{ ...assignmentFields, ...(format && { format }) }} search={materialSearch}
        key={materialSearch} searchName="materialSearch" label="Find a job material" clearHref={materialSearch || format ? href(assignmentFields) : undefined}/>
      <nav aria-label="Marketing material categories" className={flow.tabs}>
      {[undefined, ...formats].map(value => <Link key={value ?? "all"} href={href({ ...assignmentFields, ...(value && { format: value }), ...(materialSearch && { materialSearch }) })}
        aria-current={format === value ? "page" : undefined}>{value ?? "All materials"} · {groups.reduce((sum, group) =>
          sum + group.resources.filter(item => (!value || categoryOf(item) === value) && item.title.toLowerCase().includes(materialSearch.toLowerCase())).length, 0)}</Link>)}</nav>
      {!matches.length && <p>No materials match your search. <Link href={href(assignmentFields)}>Clear filters</Link></p>}
    </section>}
    {(job ? matches : groups).map(group => <div className={ui.card} key={group.reference}><PostingMaterials {...group}
      base={base} job={job} origin={origin} view="share-resources" access={job && !reference ? { levelJob:job } : {jobApplication:group.reference}}/></div>)}
    {jobMaterials.status === "AVAILABLE" && !groups.length &&
      <section className={ui.card}><h2>{job ? "Job materials" : "Materials from your jobs"}</h2><p>No marketing materials have been published here yet.</p></section>}
    {jobMaterials.status === "UNAVAILABLE" && <Feedback tone="warning">Job resources could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>}
    {choices.status === "UNAVAILABLE" && <Feedback tone="warning">Your assignments could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>}
    {!scoped && assignments.length > 1 && <nav className={styles.tabs} aria-label="Resource opportunity">{assignments.map(a =>
      <Link key={a.id} href={href({assignmentId:a.id, ...(search && {search}), ...(category && {category})})} aria-current={a.id===selected?.id ? "page" : undefined}>{a.title}</Link>)}</nav>}
    {(!job || selected) && <section className={ui.card}><h2>Resource library</h2>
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
        : !selected ? choices.status === "AVAILABLE" && (!scoped && assignments.length ? <p>Select an available assignment. <Link href={href()}>Show my assignment</Link></p>
          : <p>Your resource library opens when you have an active assignment. <Link href={base+"?view=journey-map"}>Explore levels</Link></p>)
        : <p>{search || category ? "No resources match these filters." : "No resources have been published for this opportunity yet."}</p>}
      <div className={styles.actions}>
        {library?.data?.nextCursor && <Link href={href({...filterFields,cursor:library.data.nextCursor})}>More resources</Link>}
        {cursor && selected && <Link href={href(filterFields)}>First page</Link>}
        <Link href={job ? base + "?" + new URLSearchParams({view:"level-details",job}) + "&tool=lessons" : base+"?view=journey-map"}>{job ? "Open job lessons" : "Open levels"}</Link>
      </div>
    </section>}
    {job && !selected && <div className={styles.actions}><Link href={base + "?" + new URLSearchParams({view:"level-details",job,tool:"level-leads"})}>Open My Leads</Link>
      <Link href={base + "?" + new URLSearchParams({view:"level-details",job}) + "&tool=lessons"}>Open job lessons</Link></div>}
    {(!job || selected && (ref?.available || referral?.status === "UNAVAILABLE")) && <section className={ui.card}><h2>My referral link</h2>{url ? <><Anchor href={url} target="_blank" rel="noopener noreferrer">Open my referral link</Anchor>
      <ResourceShare label="Share my referral link" material={{title:"Opportunity information",text:"Here is the program information you requested.",url}}/></>
      : ref?.available ? <JobForm realm={realm} operation="referral-link" id={selected?.id} label="Create my referral link"/> :
      referral?.status==="UNAVAILABLE" ? <Feedback tone="warning">Referral details could not be loaded. <Anchor href={retry}>Try again</Anchor></Feedback>
      : <p>A link is available when your active assignment has an approved referral destination.</p>}</section>}
    {realm === "jobs" && !scoped && !search && !category && <PbaDemoShare/>}
  </DiscoveryPage>;
}
