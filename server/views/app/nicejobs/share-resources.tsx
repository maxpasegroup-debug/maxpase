import { Button } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { knowledgeService } from "@server/services/nicejobs/knowledge";
import { resourceKinds } from "@server/services/nicejobs/knowledge-input";
import { linkUrl, referralService } from "@server/services/nicejobs/referrals";
import type { OverviewPageProps } from "./overview-types";
import ui from "@client/app/app/nicejobs/overview.module.css";
import { knowledgeDetailHref } from "./participant-knowledge";
import { PbaDemoShare } from "./pba-demo";

export async function ShareResources({userId, base, query, realm}:OverviewPageProps) {
  const search=typeof query.search==="string"?query.search.trim().slice(0,120):"";
  const category=resourceKinds.find(r=>r===query.category);
  const cursor=typeof query.cursor==="string"?query.cursor.slice(0,120):undefined;
  const href=(fields:Record<string,string>={})=>base+"?"+new URLSearchParams({view:"share-resources",...fields});
  const choices = await dashboardRead(() => referralService.assignments(userId));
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
  return <section className={ui.page}><h1 className={ui.heading}>Share &amp; Resources</h1>
    {choices.status === "UNAVAILABLE" && <Feedback tone="warning">Your assignment list could not be loaded. <Link href={href()}>Try again</Link></Feedback>}
    {assignments.length > 1 && <nav className={ui.actions} aria-label="Resource opportunity">{assignments.map(a => <Link key={a.id} href={href({assignmentId:a.id})} aria-current={a.id===selected?.id ? "page" : undefined}>{a.title}</Link>)}</nav>}
    <section className={ui.card}><h2>My referral link</h2>{url ? <><Anchor href={url} target="_blank" rel="noopener noreferrer">Open my referral link</Anchor>
      <ResourceShare label="Share my referral link" material={{title:"Opportunity information",text:"Here is the program information you requested.",url}}/></>
      : ref?.available ? <JobForm realm={realm} operation="referral-link" id={selected?.id} label="Create my referral link"/> :
      <p>{referral?.status==="UNAVAILABLE"?"Referral details are temporarily unavailable.":"A link is available when your active assignment has an approved referral destination."}</p>}</section>
    <section className={ui.card}><h2>Resource library</h2><Form action={base} method="get" className="nj-filters" key={JSON.stringify(filterFields)}><HiddenField name="view" value="share-resources"/>{selected && <HiddenField name="assignmentId" value={selected.id}/>}
      <TextField type="search" name="search" label="Find a resource" maxLength={120} defaultValue={search}/>
      <ChoiceField name="category" label="Category" defaultValue={category??""} options={[{value:"",label:"All categories"},...resourceKinds.map(value=>({value,label:value.replaceAll("_"," ").toLowerCase()}))]}/>
      <Button type="submit" color="primary" className="button">Search</Button>{(search || category) && <Link className="button secondary" href={href(assignmentFields)}>Clear filters</Link>}</Form>
      {library?.status==="UNAVAILABLE" ? <Feedback>Resources could not be loaded. <Link href={href({ ...filterFields, ...(cursor && { cursor }) })}>Try again</Link></Feedback>
      : !library?.data?.records.length ? <p>{!selected ? "Choose an active opportunity to see its resources." : search || category ? "No resources match these filters." : "No resources have been published for this opportunity yet."}</p>
      : <ul>{library.data.records.map(row=><li key={row.id}><Link href={knowledgeDetailHref(base, { view: "share-resources", ...filterFields, cursor }, row.id, "RESOURCE")}>{row.title}</Link> · {row.resourceType?.replaceAll("_"," ")}<p>{row.summary}</p></li>)}</ul>}
      {library?.data?.nextCursor && <Link href={href({search,category:category??"",cursor:library.data.nextCursor,assignmentId:selected!.id})}>More resources</Link>}
      <Link href={base+"?view=training-resources"}>Open training</Link></section>
    {realm === "jobs" && !search && !category && <PbaDemoShare/>}</section>;
}
