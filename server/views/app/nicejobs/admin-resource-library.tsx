import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { randomUUID } from "node:crypto";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, FileText, FolderOpen, Megaphone, Plus, Search } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { formatUserTime } from "@client/lib/timezone";
import { ContentPreview } from "@client/app/app/nicejobs/content-preview";
import { KnowledgeEditor } from "@client/app/app/nicejobs/knowledge-form";
import { LeadCommand, type LeadField } from "@client/app/app/nicejobs/lead-form";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import procedure from "@client/app/app/nicejobs/procedure-editor.module.css";
import styles from "@client/app/app/nicejobs/resource-library.module.css";
import type { knowledgeService } from "@server/services/nicejobs/knowledge";
import { CommunicationInbox } from "./communication-inbox";
import { resourceKinds } from "@server/services/nicejobs/knowledge-input";

type Props = {
  realm: string; base: string; kind: string;
  query: Record<string,string|string[]|undefined>;
  list: Awaited<ReturnType<typeof knowledgeService.list>> | null;
  detail: Awaited<ReturnType<typeof knowledgeService.detail>> | null;
  choices: Awaited<ReturnType<typeof knowledgeService.options>>;
};
const kinds = [
  {key:"RESOURCE",name:"Resources",singular:"resource",icon:FolderOpen},
  {key:"SOP",name:"Procedures",singular:"procedure",icon:BookOpen},
  {key:"COMMUNICATION",name:"Messages",singular:"message",icon:Megaphone},
];
const label = (value:string) => value.charAt(0)+value.slice(1).toLowerCase().replaceAll("_"," ");
const options = (values:readonly string[]) => [{value:"",label:"All"},...values.map(value=>({value,label:label(value)}))];
const filters = ["search","status","resourceType","priority","required"] as const;
function Status({value}:{value:string}) {
  return <span className={styles.status} data-status={value}>{label(value)}</span>;
}

export function AdminResourceLibrary({realm,base,kind,query,list,detail,choices}:Props) {
  const get = (key:string) => typeof query[key]==="string" ? query[key] : undefined;
  const current = kinds.find(item=>item.key===kind) ?? kinds[0];
  const scope = get("organizationId") ?? (kind === "COMMUNICATION" ? get("divisionId") : undefined);
  const href = (targetKind:string, extra:Record<string,string|undefined>={}) => {
    const search = new URLSearchParams({view:targetKind==="COMMUNICATION"?"admin-communications":"content-management",kind:targetKind});
    for (const key of ["companyId","divisionId","organizationId"]) if (get(key)) search.set(key,get(key)!);
    for (const [key,value] of Object.entries(extra)) if (value) search.set(key,value);
    return base+"?"+search;
  };
  const isMessage = kind === "COMMUNICATION";
  const messageFilters = Object.fromEntries(["status", "search", "priority", "required", "cursor"].map(key => [key, get(key)]));
  const messageHref = (params: Record<string,string|undefined> = {}) => href("COMMUNICATION", params);
  const listHref = isMessage ? messageHref(messageFilters) : href(kind);
  const selectedOrg = choices.organizations.find(org=>org.id===scope);
  const canCreate = !!list?.canManage && (scope ? !!selectedOrg : choices.organizations.length>0);
  const createHref = href(kind,{...(isMessage && messageFilters),panel:"create"});
  const createLink = <Anchor className={styles.primary} href={createHref}><Plus size={17}/>New {current.singular}</Anchor>;
  const back = <Anchor className={styles.back} href={listHref}><ArrowLeft size={15}/>Back to {current.name.toLowerCase()}</Anchor>;
  if (!detail && get("panel")==="create" && canCreate) {
    const procedurePage = kind === "SOP";
    return <section className={procedurePage ? procedure.page : styles.workspace}>
      {procedurePage ? <>
        <Anchor className={procedure.back} href={listHref}><ArrowLeft size={15} aria-hidden="true"/>Back to procedures</Anchor>
        <header className={procedure.pageTitle}><span className={procedure.titleIcon}><BookOpen size={24} aria-hidden="true"/></span>
          <div><h1>New procedure</h1><p>Save your standard operating procedure as a draft, then submit it for review.</p></div>
        </header>
      </> : <>{back}<h1>New {current.singular}</h1></>}
      <KnowledgeEditor procedurePage={procedurePage} realm={realm} base={base} kind={kind} choices={choices} organization={scope} savedHref={listHref}
        command={{operation:"CREATE",kind,idempotencyKey:randomUUID()}}/></section>;
  }
  if (detail) {
    const v=detail.version;
    const recordHref=href(kind,{...(isMessage && messageFilters),versionId:v.id});
    const org=choices.organizations.find(item=>item.id===v.organizationId);
    const action=(operation:string,title:string,fields:LeadField[]=[]) => <LeadCommand realm={realm} actionType="KNOWLEDGE"
      command={{operation,versionId:v.id,revision:v.revision,idempotencyKey:randomUUID()}} label={title} fields={fields}
      resultHref={operation==="NEW_VERSION"?listHref:undefined}/>;
    const editable=v.status==="DRAFT" && detail.canManage;
    if (get("panel")==="edit" && editable) {
      const initial={...v,effectiveAt:v.effectiveAt?.toISOString().slice(0,16),reviewAt:v.reviewAt?.toISOString().slice(0,16),expiresAt:v.expiresAt?.toISOString().slice(0,16),
        relatedVersionId:v.related?.id,steps:v.steps.map(s=>({title:s.title,instruction:s.instruction,checklist:s.checklist??"",warning:s.warning??"",escalation:s.escalation??"",resourceVersionId:s.resource?.id??"",taskId:s.task?.id??""}))};
      return <section className={styles.workspace}><Anchor href={recordHref} className={styles.back}><ArrowLeft size={15}/>Back to details</Anchor><h1>Edit {current.singular}</h1>
        <KnowledgeEditor key={v.id+":"+v.revision} realm={realm} base={base} kind={kind} initial={initial} choices={choices} organization={scope} savedHref={listHref}
          command={{operation:"EDIT",versionId:v.id,revision:v.revision,idempotencyKey:randomUUID()}}/></section>;
    }
    const recipients=choices.workers.filter(w=>(v.recipientGroup ? v.recipientGroup.divisionIds.includes(w.divisionId) : v.audience==="COMPANY"||w.divisionId===v.organizationId)
      && (!v.assignmentId||w.id===v.assignmentId) && (!v.jobId||w.jobId===v.jobId) && (!v.jobVersionId||w.jobVersionId===v.jobVersionId) && (!v.managerId||w.managerId===v.managerId));
    const latest=detail.versions[0]?.id===v.id;
    const time=(date:Date|null)=>date?formatUserTime(date,detail.timezone):null;
    return <section className={styles.workspace}>{back}<header className={styles.top}><div><div className={styles.meta}><Status value={v.status}/>Version {v.number}</div>
      <h1>{v.title}</h1>{v.summary&&<p>{v.summary}</p>}</div>{editable&&<Anchor className={styles.primary} href={href(kind,{...(isMessage && messageFilters),versionId:v.id,panel:"edit"})}>Edit draft<ArrowRight size={16}/></Anchor>}</header>
      <div className={styles.columns}><div className={styles.stack}><section className={styles.panel}><h2>{isMessage ? "Message" : "Content"}</h2>
        {v.resourceType&&<p>{label(v.resourceType)}</p>}{v.purpose&&<p>{v.purpose}</p>}{v.body&&<p className={styles.body}>{v.body}</p>}{v.url&&<ResourceMedia src={v.url} title={v.title} type={v.resourceType}/>}{v.url&&<Anchor href={v.url} target="_blank">Open resource link <ArrowRight size={14}/></Anchor>}
        {detail.privateStorage==="NOT_CONFIGURED"&&<p>Private file access is unavailable.</p>}
        {detail.file&&detail.privateStorage==="CONFIGURED"&&<ContentPreview realm={realm} base={base} management versionId={v.id} filename={detail.file.filename} mime={detail.file.mime} captions={v.captions} transcript={v.transcript}/>}
        {v.steps.length>0&&<ol className={styles.steps}>{v.steps.map(step=><li key={step.id}><strong>{step.title}</strong><p className={styles.body}>{step.instruction}</p>
          {step.checklist&&<p>Checklist · {step.checklist}</p>}{step.warning&&<p>Warning · {step.warning}</p>}{step.escalation&&<p>Escalation · {step.escalation}</p>}
          {step.resource&&<Anchor href={href("RESOURCE",{versionId:step.resource.id})}>{step.resource.title}</Anchor>}{step.task&&<p>Task · {step.task.title}</p>}</li>)}</ol>}
        {(v.related||detail.relatedSops.length>0)&&<><h3>Related procedures</h3>{[...(v.related?[v.related]:[]),...detail.relatedSops].map(s=><p key={s.id}><Anchor href={href("SOP",{versionId:s.id})}>{s.title} · v{s.number}</Anchor></p>)}</>}
      </section><section className={styles.panel}><h2>{isMessage ? "Recipients" : "Sharing"}</h2><dl className={styles.facts}>
        <div><dt>Audience</dt><dd>{(v.recipientUserId ? detail.registeredRecipient ?? "Registered participant" : undefined)??v.recipientGroup?.name??(detail.relatedJobVersion ? detail.relatedJobVersion.title+" · v"+detail.relatedJobVersion.number : detail.relatedJob?.code)??(v.assignmentId?choices.workers.find(w=>w.id===v.assignmentId)?.name:undefined)??(v.managerId?choices.managers.find(m=>m.id===v.managerId)?.name:undefined)??label(v.audience)}{org?" · "+org.name:""}</dd></div>
        <div><dt>Visibility</dt><dd>{v.visibility==="WORKER"?"Participants in the audience":"Management only"}</dd></div><div><dt>Acknowledgement</dt><dd>{v.requiredAck?"Required":"Optional"}</dd></div></dl>
        {detail.customerMaterial?<ResourceShare material={detail.customerMaterial}/>:v.resourceType==="CUSTOMER_MATERIAL"&&<p>{v.privateReference?"This file stays private.":"Customer sharing becomes available for the current, reviewed and published version."}</p>}
        {detail.canNotify&&(recipients.length?action("NOTIFY","Notify participants",[{name:"assignmentIds",label:"Recipients (up to 25)",type:"multiple",required:true,choices:recipients}]):<p>No matching participant assignments are available.</p>)}
        {v.recipientUserId && detail.canReadReceipts && v.requiredAck && <p>{v.recipientAcknowledgedAt ? "Acknowledged · "+time(v.recipientAcknowledgedAt) : "Awaiting acknowledgement"}</p>}
        {!v.recipientUserId && detail.canReadReceipts&&<Disclosure title="Acknowledgement history">{detail.receipts.length?<ul>{detail.receipts.map(r=><li key={r.id}>{r.assignment.profile.person.displayName} · {time(r.acknowledgedAt)??"Awaiting acknowledgement"}</li>)}</ul>:<p>No acknowledgements recorded.</p>}
          {detail.receiptNextCursor&&<Anchor href={href(kind,{...(isMessage && messageFilters),versionId:v.id,receiptCursor:detail.receiptNextCursor})}>More acknowledgements</Anchor>}</Disclosure>}
      </section></div><div className={styles.stack}><section className={styles.panel}><h2>{isMessage ? "Publication status" : "Publication"}</h2>
        <dl className={styles.facts}><div><dt>Effective</dt><dd>{time(v.effectiveAt)??"On publication"}</dd></div>{v.reviewAt&&<div><dt>Review due</dt><dd>{time(v.reviewAt)}</dd></div>}{v.scheduledAt&&<div><dt>Scheduled</dt><dd>{time(v.scheduledAt)}</dd></div>}{v.expiresAt&&<div><dt>Expires</dt><dd>{time(v.expiresAt)}</dd></div>}</dl>
        {isMessage && v.status === "DRAFT" && <p>This draft needs an independent review before publication.</p>}
        {editable&&action("SUBMIT","Submit for review")}
        {v.status==="IN_REVIEW"&&!v.reviewedAt&&<>{detail.canReview?action("REVIEW","Record independent review",[{name:"reason",label:"Review notes",required:true,type:"textarea"}]):<p>Another reviewer must approve this draft before publication.</p>}</>}
        {v.reviewedAt&&<p>Reviewed {time(v.reviewedAt)}{detail.isReviewer && ["IN_REVIEW","SCHEDULED"].includes(v.status) ? " · A different publisher must release this version." : ""}</p>}
        {["IN_REVIEW","SCHEDULED"].includes(v.status)&&v.reviewedAt&&detail.canPublish&&!detail.isReviewer&&action("PUBLISH",isMessage ? "Publish message" : "Publish version")}
        {kind==="COMMUNICATION"&&v.status==="IN_REVIEW"&&v.reviewedAt&&detail.canManage&&!detail.isReviewer&&action("SCHEDULE","Schedule publication",[{name:"scheduledAt",label:"Publication time (UTC)",required:true,type:"datetime-local"}])}
        {latest&&v.publishedAt&&kind!=="COMMUNICATION"&&detail.canManage&&action("NEW_VERSION","Create next draft")}
        {v.status!=="ARCHIVED"&&detail.canManage&&<Disclosure title={isMessage ? "Archive message" : "Archive this version"}>{action("ARCHIVE",isMessage ? "Archive message" : "Archive version",[{name:"reason",label:"Archive reason",required:true}])}</Disclosure>}
      </section>{(!isMessage || detail.versions.length > 1) && <section className={styles.panel}><h2>Version history</h2>{detail.versions.map(r=><Anchor className={styles.version} key={r.id} href={href(kind,{versionId:r.id})} aria-current={r.id===v.id?"page":undefined}>Version {r.number}<Status value={r.status}/></Anchor>)}</section>}
      {kind==="SOP"&&v.publishedAt&&detail.canManage&&<section className={styles.panel}><h2>Related work</h2>{([["TASK","task",choices.tasks],["LEAD","lead",choices.workLeads],["FOLLOWUP","follow-up",choices.workFollowups]] as const).map(([type,title,items])=><Disclosure key={type} title={"Link to "+title}><LeadCommand realm={realm} actionType="KNOWLEDGE" command={{operation:"LINK",versionId:v.id,revision:v.revision,resourceType:type,idempotencyKey:randomUUID()}} label={"Link "+title} fields={[{name:"resourceId",label:title,type:"select",required:true,choices:items}]}/></Disclosure>)}</section>}
      </div></div></section>;
  }

  if (isMessage && list) {
    const scopeParams = Object.fromEntries(["companyId", "divisionId", "organizationId"].flatMap(key => {
      const value = get(key);
      return value ? [[key,value]] : [];
    }));
    return <CommunicationInbox base={base} href={messageHref} list={list} canCreate={canCreate}
      filters={messageFilters} scope={{ ...scopeParams, view: "admin-communications", kind: "COMMUNICATION" }} organizations={choices.organizations}/>;
  }
  const filtered=filters.some(key=>!!get(key));
  return <section className={styles.workspace}><header className={styles.top}><div><h1>{kind==="COMMUNICATION"?"Participant communications":"Content library"}</h1>
    <p>{kind==="COMMUNICATION"?"Manage messages, recipients and acknowledgements.":"Manage resources and procedures for your participants."}</p></div>{canCreate&&createLink}</header>
    <div className={styles.library}><AdminTabNav aria-label="Content types" className={styles.tabs}>{kinds.map(({key,name,icon:Icon})=><Anchor key={key} href={href(key)} aria-current={key===kind?"page":undefined}><Icon size={16}/>{name}</Anchor>)}</AdminTabNav>
      <AdminDirectoryFilters title="Find content" active={Boolean(filtered)}><Form action={base} method="get" className={styles.filters}>{["view","companyId","divisionId","organizationId"].map(key=>get(key)&&<HiddenField key={key} name={key} value={get(key)}/>)}<HiddenField name="kind" value={kind}/>
        <TextField name="search" label="Search" placeholder="Title or description" startContent={<Search size={16}/>} maxLength={200} defaultValue={get("search")}/>
        <ChoiceField name="status" label="Status" options={options(["DRAFT","IN_REVIEW","SCHEDULED","PUBLISHED","ARCHIVED","EXPIRED"])} defaultValue={get("status")??""}/>
        {kind==="RESOURCE"&&<ChoiceField name="resourceType" label="Resource type" options={options(resourceKinds)} defaultValue={get("resourceType")??""}/>}
        <ChoiceField name="priority" label="Priority" options={options(["LOW","NORMAL","HIGH","CRITICAL"])} defaultValue={get("priority")??""}/>
        <div className={styles.filterActions}><Checkbox name="required" value="true" defaultSelected={get("required")==="true"}>Acknowledgement required</Checkbox>
          <Button type="submit" variant="bordered">Apply filters</Button>{filtered&&<Anchor href={listHref}>Clear filters</Anchor>}</div>
      </Form></AdminDirectoryFilters>
      {list?.records.length?<ul className={styles.rows}>{list.records.map(r=><li key={r.id}><Anchor className={styles.row} href={href(kind,{versionId:r.id})}>
        <span className={styles.fileIcon}><FileText size={19}/></span><span><strong>{r.title}</strong><small>{r.resourceType?label(r.resourceType)+" · ":""}{label(r.audience)} · v{r.number}</small>{r.summary&&<small>{r.summary}</small>}</span>
        <span className={styles.rowState}><Status value={r.status}/><small>{formatUserTime(r.updatedAt,list.timezone)}</small></span><ChevronRight size={16}/></Anchor></li>)}</ul>:
        <div className={styles.empty}><current.icon size={28}/><h2>{filtered?"No matching "+current.name.toLowerCase():"No "+current.name.toLowerCase()+" yet"}</h2>
          {filtered && <p>Change your search or clear the filters above.</p>}</div>}
      {list?.nextCursor&&<Anchor className={styles.next} href={href(kind,{...Object.fromEntries(filters.map(key=>[key,get(key)])),cursor:list.nextCursor})}>Next page<ArrowRight size={15}/></Anchor>}
    </div></section>;
}
