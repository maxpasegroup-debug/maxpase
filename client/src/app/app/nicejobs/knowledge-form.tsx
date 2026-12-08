"use client";
import { Anchor } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Checkbox } from "@client/components/ui/primitives";
import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./resource-library.module.css";
import { FileText, Save, SlidersHorizontal, UsersRound } from "lucide-react";
import { ProcedureOptions, ProcedureSteps, type ProcedureStep } from "./procedure-editor";
import procedure from "./procedure-editor.module.css";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { ContentUpload } from "./content-upload";
type Choice={id:string;name:string};
const messageAudiences = [
  { id: "DIVISION", name: "Everyone in this division" },
  { id: "JOB", name: "People in one job (all versions)" },
  { id: "JOB_VERSION", name: "People on one job version" },
  { id: "ASSIGNMENT", name: "One person in a specific role" },
  { id: "MANAGER_GROUP", name: "A manager’s team" },
];
export type KnowledgeChoices={companyId:string;organizations:Choice[];recipientGroups?: (Choice & {organizationId:string;kind:string;divisionIds:string[]})[];jobs:Choice[];jobVersions:Choice[];workers:(Choice & {divisionId:string})[];managers:Choice[];resources:Choice[];tasks:Choice[];sops:Choice[];workLeads:Choice[];workFollowups:Choice[]};
export function KnowledgeEditor({realm,base,kind,command,choices,initial={},savedHref,organization,procedurePage=false}:{
  realm:string;base:string;kind:string;command:Record<string,unknown>;choices:KnowledgeChoices;initial?:Record<string,unknown>;savedHref?:string;organization?:string;procedurePage?:boolean;
}) {
  const defaultOrganization = organization || (choices.organizations.length === 1 ? choices.organizations[0].id : "");
  const router=useRouter(),[values,setValues]=useState<Record<string,unknown>>({organizationId:defaultOrganization,audience:defaultOrganization === choices.companyId ? "COMPANY" : "DIVISION",visibility:"WORKER",priority:"NORMAL",resourceType:"LINK",communicationType:"ANNOUNCEMENT",...initial});
  useEffect(() => {
    if (kind !== "COMMUNICATION") return;
    const changed = (event: StorageEvent) => {
      if (event.key === "nicejobs.recipient-groups." + choices.companyId) router.refresh();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [kind, choices.companyId, router]);
  const [source,setSource]=useState(initial.privateReference ? "file" : initial.body ? "text" : "link");
  const [steps,setSteps] = useState<ProcedureStep[]>(() => ((initial.steps as Record<string,string>[] | undefined) ?? [{title:"",instruction:""}])
    .map((fields, key) => ({ key, fields })));
  const organizationId = String(values.organizationId ?? "");
  const [uploadBusy,setUploadBusy]=useState(false);
  const [state,action,pending]=useActionState(async(s:ApplicationActionState,f:FormData)=>{const payload:Record<string,unknown>={title:values.title,summary:values.summary??"",captions:values.captions??"",transcript:values.transcript??"",purpose:values.purpose??"",audience:values.audience,organizationId:values.organizationId,visibility:values.visibility,priority:values.priority,requiredAck:!!values.requiredAck,steps:kind==="SOP"?steps.map(({fields})=>Object.fromEntries(Object.entries(fields).filter(([,v])=>v))):[]};
    for(const key of ["recipientGroupId","jobId","jobVersionId","assignmentId","managerId"])if(values[key])payload[key]=values[key];
    for(const key of ["effectiveAt","reviewAt","expiresAt"])if(values[key])payload[key]=new Date(String(values[key])+"Z").toISOString();
    if(kind==="RESOURCE"){payload.resourceType=values.resourceType;const key=source==="file"?"privateReference":source==="link"?"url":"body"; if(values[key])payload[key]=values[key];}
    if(kind==="COMMUNICATION"){payload.body=values.body;payload.communicationType=values.communicationType;if(values.relatedVersionId)payload.relatedVersionId=values.relatedVersionId;}
    f.set("operation","KNOWLEDGE");f.set("command",JSON.stringify({...command,confirmed:f.get("confirmed")==="on",payload}));const result=await applicationAction(s,f);if(result.success && savedHref && result.reference) {
      const next = new URL(savedHref, window.location.origin);
      next.searchParams.set("versionId",result.reference);
      window.location.assign(next.pathname+next.search);
    } else if(result.success) router.refresh();
    return result;},{});
  const set=(key:string,value:unknown)=>setValues(v=>({...v,[key]:value}));
  const input=(key:string,label:string,type="text",required=false)=><div key={key} className="nj-field"><TextField aria-label={label} type={type} value={String(values[key]??"")} onChange={e=>set(key,e.currentTarget.value)} isRequired={required} maxLength={type==="url"?2000:key==="title"?200:key==="privateReference"?120:1000} label={label} /></div>;
  const area=(key:string,label:string,required=false,minRows?:number)=><div key={key} className="nj-field"><TextAreaField aria-label={label} value={String(values[key]??"")} onChange={e=>set(key,e.currentTarget.value)} isRequired={required} minRows={minRows} maxLength={key === "transcript" ? 40000 : key === "captions" ? 12000 : key === "summary" || key === "purpose" ? 1000 : 4000} label={label} /></div>;
  const select=(key:string,label:string,items:Choice[],required=false)=><div key={key} className="nj-field"><ChoiceField aria-label={label} value={String(values[key]??"")} required={required} label={label} disabled={key==="organizationId" && !!organization || key==="visibility" && kind==="RESOURCE" && values.resourceType==="CUSTOMER_MATERIAL"}
    onValueChange={value=>setValues(previous=>{
      if (key==="organizationId" || key==="audience") {
        const audience = key === "audience" ? value : value === choices.companyId ? "COMPANY" : "DIVISION";
        return {...previous,[key]:value,audience,jobId:"",jobVersionId:"",assignmentId:"",managerId:"",...(key==="organizationId"?{privateReference:""}:{})};
      }
      if (key==="resourceType" && value==="CUSTOMER_MATERIAL") return {...previous,resourceType:value,visibility:"WORKER"};
      return {...previous,[key]:value};
    })} options={[...(required ? [] : [{ value:"",label:"None" }]),...items.map(i=>({value:i.id,label:i.name}))]} placeholder="Select an option" /></div>;
  const enums=(list:string[])=>list.map(id=>({id,name:id.charAt(0)+id.slice(1).toLowerCase().replaceAll("_"," ")}));
  const workers=choices.workers.filter(w=>w.divisionId===organizationId);
  const isMessage = kind === "COMMUNICATION";
  const groupPrefix = "recipient-group:";
  const groups = (choices.recipientGroups ?? []).filter(group => !organization || group.organizationId === organization);
  const group = groups.find(row => row.id === values.recipientGroupId);
  const recipientValue = values.recipientGroupId ? groupPrefix + values.recipientGroupId : organizationId;
  const recipientOptions = [
    ...choices.organizations.filter(org => !organization || org.id === organization).map(org => ({ value: org.id, label: org.name })),
    ...groups.map(g => ({ value: groupPrefix + g.id, label: g.name + (g.kind === "COMPANY" ? " · Company group" : " · Division group") })),
  ];
  const target = <>
    {values.audience === "JOB" && select("jobId", "Job", choices.jobs, true)}
    {values.audience === "JOB_VERSION" && select("jobVersionId", isMessage ? "Job version" : "Pinned job version", choices.jobVersions, true)}
    {values.audience === "ASSIGNMENT" && select("assignmentId", isMessage ? "Participant and job" : "Worker", workers, true)}
    {values.audience === "MANAGER_GROUP" && select("managerId", isMessage ? "Manager" : "Manager group", choices.managers, true)}
  </>;
  const scheduleFields = <>
    {input("effectiveAt","Effective time (UTC)","datetime-local")}
    {input("reviewAt","Review time (UTC)","datetime-local")}
    {input("expiresAt","Expiry time (UTC)","datetime-local")}
  </>;
  const publishingFields = <>{select("priority","Priority",enums(["LOW","NORMAL","HIGH","CRITICAL"]),true)}{scheduleFields}</>;
  const acknowledgement = <Checkbox isSelected={!!values.requiredAck} onChange={e=>set("requiredAck",e.currentTarget.checked)}>Require acknowledgement</Checkbox>;
  const stepBuilder = <ProcedureSteps steps={steps} setSteps={setSteps} resources={choices.resources} tasks={choices.tasks}/>;
  const feedback = <>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}</>;
  return <Form method="post" className={procedurePage ? procedure.editor : isMessage ? `${styles.editor} ${styles.composer}` : styles.editor} onSubmit={e=>{
    e.preventDefault();
    if(pending || state.success || uploadBusy) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(()=>action(data));
  }}>
    <HiddenField name="realm" value={realm}/>
    {procedurePage ? <div className={procedure.columns}>
      <div className={procedure.stack}>
        <section className={procedure.card} aria-labelledby="procedure-details">
          <header className={procedure.cardHeader}><FileText size={19} aria-hidden="true"/><h2 id="procedure-details">Procedure details</h2></header>
          <div className={procedure.cardFields}>
            {input("title", "Procedure title", "text", true)}
            {area("purpose", "Purpose", true, 2)}
            <ProcedureOptions label="Add a description">{area("summary", "Description", false, 2)}</ProcedureOptions>
          </div>
        </section>
        {stepBuilder}
      </div>
      <div className={procedure.sidebar}>
        <section className={procedure.card} aria-labelledby="procedure-audience">
          <header className={procedure.cardHeader}><UsersRound size={18} aria-hidden="true"/><h2 id="procedure-audience">Audience</h2></header>
          <div className={procedure.cardFields}>
            {select("organizationId", "Company or division", choices.organizations, true)}
            {organizationId && organizationId !== choices.companyId && select("audience", "Who can use it", messageAudiences, true)}
            {target}
            {select("visibility", "Visible to", [{id:"WORKER",name:"Participants in the audience"},{id:"MANAGEMENT",name:"Management only"}], true)}
          </div>
        </section>
        <section className={procedure.card} aria-labelledby="procedure-settings">
          <header className={procedure.cardHeader}><SlidersHorizontal size={18} aria-hidden="true"/><h2 id="procedure-settings">Publishing settings</h2></header>
          <div className={procedure.cardFields}>
            {select("priority", "Priority", enums(["LOW","NORMAL","HIGH","CRITICAL"]), true)}
            {acknowledgement}
            <ProcedureOptions label="Schedule and review dates">{scheduleFields}</ProcedureOptions>
          </div>
          <div className={procedure.saveArea}>
            {feedback}
            <SubmitButton name="confirmed" value="on" pending={pending} pendingLabel="Saving…" isDisabled={!!state.success}>
              <Save size={16} aria-hidden="true"/>Save draft
            </SubmitButton>
          </div>
        </section>
      </div>
    </div> : isMessage ? <>
      <div className={styles.messageFields}>
        {input("title", "Subject", "text", true)}
        {area("body", "Message", true, 5)}
      </div>
      <fieldset className={styles.recipients}><legend>Recipients</legend>
        <div className={styles.grid}>
          <ChoiceField label="Company or division" value={recipientOptions.some(o => o.value === recipientValue) ? recipientValue : ""}
            required options={recipientOptions} placeholder="Choose recipients" onValueChange={value => {
              const next = value.startsWith(groupPrefix) ? groups.find(g => g.id === value.slice(groupPrefix.length)) : undefined;
              setValues(previous => ({ ...previous, organizationId: next?.organizationId ?? value, recipientGroupId: next?.id ?? "",
                audience: next ? "RECIPIENT_GROUP" : value === choices.companyId ? "COMPANY" : "DIVISION", jobId:"", jobVersionId:"", assignmentId:"", managerId:"" }));
            }}/>
          {organizationId && !values.recipientGroupId && organizationId !== choices.companyId && select("audience", "Audience", messageAudiences, true)}
          {organizationId && target}
        </div>
        <Anchor href={base + "?" + new URLSearchParams({view:"founder-companies", companyId:choices.companyId, registrySection:"audiences"})} target="_blank" rel="noopener noreferrer">Manage recipient groups (opens in a new tab)</Anchor>
        {Boolean(values.recipientGroupId) && <p className={styles.hint}>{group
          ? "Participants in " + group.divisionIds.map(id => choices.organizations.find(org => org.id === id)?.name ?? "an included division").join(", ")
          : "This group is unavailable. Choose recipients to save this draft."}</p>}
        {organizationId === choices.companyId && !values.recipientGroupId && <p className={styles.hint}>
          {values.visibility === "MANAGEMENT" ? "Visible to company management." : "Visible to participants across the company after publication."}
        </p>}
        <Checkbox isSelected={values.visibility === "MANAGEMENT"} onChange={e => set("visibility", e.currentTarget.checked ? "MANAGEMENT" : "WORKER")}>Limit visibility to management</Checkbox>
      </fieldset>
      <div className={styles.messageOptions}>
        <NativeDisclosure title="More options">
          <div className={styles.fields}>
            <div className={styles.grid}>
              {select("communicationType","Message type",enums(["ANNOUNCEMENT","OPERATIONAL_UPDATE","SOP_CHANGE","POLICY_NOTICE","TRAINING_NOTICE","MANAGER_INSTRUCTION","REMINDER","GENERAL"]),true)}
              {select("relatedVersionId", "Related published SOP", choices.sops)}
              {publishingFields}
            </div>
            {acknowledgement}
            {area("summary", "Description")}
            {area("purpose", "Purpose")}
          </div>
        </NativeDisclosure>
      </div>
      <div className={styles.messageFooter}>
        <SubmitButton color="primary" className="button" name="confirmed" value="on" pending={pending} pendingLabel="Saving…" isDisabled={!!state.success}>Save draft</SubmitButton>
      </div>
    </> : <>
    <fieldset className={styles.fields}><legend>Details</legend>{input("title","Title","text",true)}{area("summary","Description")}{area("purpose","Purpose",kind==="SOP")}</fieldset>
    <fieldset className={styles.fields}><legend>Audience and visibility</legend><div className={styles.grid}>
      {select("organizationId","Company or division",choices.organizations,true)}
      {select("audience","Audience",enums(organizationId===choices.companyId?["COMPANY"]:["DIVISION","JOB","JOB_VERSION","ASSIGNMENT","MANAGER_GROUP"]),true)}
      {target}
      {select("visibility","Visible to",[{id:"WORKER",name:"Participants in the audience"},{id:"MANAGEMENT",name:"Management only"}],true)}
    </div></fieldset>
    {kind==="SOP" && stepBuilder}
    {kind==="RESOURCE"&&<fieldset className={styles.fields}><legend>Resource content</legend>
      <div className={styles.grid}>{select("resourceType","Resource type",enums(["DOCUMENT","PDF","IMAGE","VIDEO","AUDIO","LINK","TEMPLATE","CHECKLIST","REFERENCE","CUSTOMER_MATERIAL"]),true)}
        <ChoiceField label="Content source" value={source} disabled={uploadBusy} onValueChange={setSource} options={[{value:"link",label:"Web link"},{value:"text",label:"Written content"},{value:"file",label:"Private file"}]}/></div>
      {values.resourceType==="CUSTOMER_MATERIAL"&&<p className={styles.hint}>Participants can share approved text or links with customers after publication. Uploaded files stay private.</p>}
      {source==="text"?area("body","Reference text",true):source==="link"?input("url","HTTPS link","url",true):<>
        <ContentUpload key={organizationId} realm={realm} base={base} organizationId={organizationId} onBusy={setUploadBusy} onUpload={file=>setValues(previous=>({...previous,privateReference:file.id,resourceType:previous.resourceType==="CUSTOMER_MATERIAL"?"CUSTOMER_MATERIAL":file.mediaType}))}/>
        {input("privateReference","Private storage reference","text",true)}{area("captions","Image caption or WebVTT captions")}{area("transcript","Audio or video transcript")}
      </>}
    </fieldset>}
    <fieldset className={styles.fields}><legend>Publishing settings</legend><div className={styles.grid}>{publishingFields}</div>{acknowledgement}</fieldset>
    <div className={styles.save}><Checkbox value="on" name="confirmed" isRequired>Confirm {command.operation==="EDIT"?"draft changes":"creation"}</Checkbox><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving…" isDisabled={!!state.success||uploadBusy}>{command.operation==="EDIT"?"Save draft":"Create draft"}</SubmitButton></div>
    </>}
    {!procedurePage && feedback}
  </Form>;
}
