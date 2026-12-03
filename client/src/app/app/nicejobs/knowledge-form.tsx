"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { startTransition, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./resource-library.module.css";
import { Plus, Trash2 } from "lucide-react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { ContentUpload } from "./content-upload";
type Choice={id:string;name:string};
export type KnowledgeChoices={companyId:string;organizations:Choice[];jobs:Choice[];jobVersions:Choice[];workers:(Choice & {divisionId:string})[];managers:Choice[];resources:Choice[];tasks:Choice[];sops:Choice[];workLeads:Choice[];workFollowups:Choice[]};
export function KnowledgeEditor({realm,base,kind,command,choices,initial={},savedHref,organization}:{
  realm:string;base:string;kind:string;command:Record<string,unknown>;choices:KnowledgeChoices;initial?:Record<string,unknown>;savedHref?:string;organization?:string;
}) {
  const defaultOrganization = organization || (choices.organizations.length === 1 ? choices.organizations[0].id : "");
  const router=useRouter(),[values,setValues]=useState<Record<string,unknown>>({organizationId:defaultOrganization,audience:defaultOrganization === choices.companyId ? "COMPANY" : "DIVISION",visibility:"WORKER",priority:"NORMAL",resourceType:"LINK",communicationType:"ANNOUNCEMENT",...initial});
  const [source,setSource]=useState(initial.privateReference ? "file" : initial.body ? "text" : "link");
  const [steps,setSteps]=useState<Record<string,string>[]>((initial.steps as Record<string,string>[]|undefined)??[{title:"",instruction:""}]);
  const organizationId = String(values.organizationId ?? "");
  const [uploadBusy,setUploadBusy]=useState(false);
  const [state,action,pending]=useActionState(async(s:ApplicationActionState,f:FormData)=>{const payload:Record<string,unknown>={title:values.title,summary:values.summary??"",captions:values.captions??"",transcript:values.transcript??"",purpose:values.purpose??"",audience:values.audience,organizationId:values.organizationId,visibility:values.visibility,priority:values.priority,requiredAck:!!values.requiredAck,steps:kind==="SOP"?steps.map(step=>Object.fromEntries(Object.entries(step).filter(([,v])=>v))):[]};
    for(const key of ["jobId","jobVersionId","assignmentId","managerId"])if(values[key])payload[key]=values[key];
    for(const key of ["effectiveAt","reviewAt","expiresAt"])if(values[key])payload[key]=new Date(String(values[key])+"Z").toISOString();
    if(kind==="RESOURCE"){payload.resourceType=values.resourceType;const key=source==="file"?"privateReference":source==="link"?"url":"body"; if(values[key])payload[key]=values[key];}
    if(kind==="COMMUNICATION"){payload.body=values.body;payload.communicationType=values.communicationType;if(values.relatedVersionId)payload.relatedVersionId=values.relatedVersionId;}
    f.set("operation","KNOWLEDGE");f.set("command",JSON.stringify({...command,confirmed:f.get("confirmed")==="on",payload}));const result=await applicationAction(s,f);if(result.success && savedHref && result.reference) {
      const next = new URL(savedHref, window.location.origin);
      next.searchParams.set("versionId",result.reference);
      router.push(next.pathname+next.search);
    } else if(result.success) router.refresh();
    return result;},{});
  const set=(key:string,value:unknown)=>setValues(v=>({...v,[key]:value}));
  const input=(key:string,label:string,type="text",required=false)=><div key={key} className="nj-field"><TextField aria-label={label} type={type} value={String(values[key]??"")} onChange={e=>set(key,e.currentTarget.value)} isRequired={required} maxLength={type==="url"?2000:key==="title"?200:key==="privateReference"?120:1000} label={label} /></div>;
  const area=(key:string,label:string,required=false)=><div key={key} className="nj-field"><TextAreaField aria-label={label} value={String(values[key]??"")} onChange={e=>set(key,e.currentTarget.value)} isRequired={required} maxLength={key === "transcript" ? 40000 : key === "captions" ? 12000 : key === "summary" || key === "purpose" ? 1000 : 4000} label={label} /></div>;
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
  return <Form method="post" className={styles.editor} onSubmit={e=>{e.preventDefault();if(pending||state.success||uploadBusy)return;const f=new FormData(e.currentTarget);startTransition(()=>action(f));}}>
    <HiddenField name="realm" value={realm}/>
    <fieldset className={styles.fields}><legend>Details</legend>{input("title","Title","text",true)}{area("summary","Description")}{area("purpose","Purpose",kind==="SOP")}</fieldset>
    <fieldset className={styles.fields}><legend>Audience and visibility</legend><div className={styles.grid}>
      {select("organizationId","Company or division",choices.organizations,true)}
      {select("audience","Audience",enums(organizationId===choices.companyId?["COMPANY"]:["DIVISION","JOB","JOB_VERSION","ASSIGNMENT","MANAGER_GROUP"]),true)}
      {values.audience==="JOB"&&select("jobId","Job",choices.jobs,true)}{values.audience==="JOB_VERSION"&&select("jobVersionId","Pinned job version",choices.jobVersions,true)}{values.audience==="ASSIGNMENT"&&select("assignmentId","Worker",workers,true)}{values.audience==="MANAGER_GROUP"&&select("managerId","Manager group",choices.managers,true)}
      {select("visibility","Visible to",[{id:"WORKER",name:"Participants in the audience"},{id:"MANAGEMENT",name:"Management only"}],true)}
    </div></fieldset>
    {kind==="SOP"&&<fieldset><legend>Steps</legend>{steps.map((step,index)=><fieldset key={index}><legend>Step {index+1}</legend>{["title","instruction","checklist","warning","escalation"].map(key=><div key={key} className="nj-field">{key==="instruction"?<TextAreaField aria-label={`Step ${index+1} instruction`} value={step[key]??""} isRequired maxLength={4000} onChange={e=>{const value=e.currentTarget.value;setSteps(rows=>rows.map((r,i)=>i===index?{...r,[key]:value}:r));}} label={key[0].toUpperCase()+key.slice(1)} />:<TextField aria-label={`Step ${index+1} ${key}`} value={step[key]??""} isRequired={key==="title"} maxLength={key==="title"?200:1000} onChange={e=>{const value=e.currentTarget.value;setSteps(rows=>rows.map((r,i)=>i===index?{...r,[key]:value}:r));}} label={key[0].toUpperCase()+key.slice(1)} />}</div>)}{[["resourceVersionId","Resource",choices.resources],["taskId","Task",choices.tasks]].map(([key,label,items])=><div key={String(key)} className="nj-field"><ChoiceField aria-label={`Step ${index+1} ${label}`} value={step[String(key)]??""} label={String(label)} onValueChange={selectedValue => {const value=selectedValue;setSteps(rows=>rows.map((r,i)=>i===index?{...r,[String(key)]:value}:r));}}
      options={[{ value: "", label: "None" }, ...(items as Choice[]).map(i=>({ value: i.id, label: i.name }))]} /></div>)}<Button type="button" title="Remove step" aria-label={`Remove step ${index+1}`} onClick={()=>setSteps(rows=>rows.filter((_,i)=>i!==index))}><Trash2 size={18}/></Button></fieldset>)}<Button type="button" aria-label="Add step" title="Add step" isDisabled={steps.length>=30} onClick={()=>setSteps(rows=>[...rows,{title:"",instruction:""}])}><Plus size={18}/></Button></fieldset>}
    {kind==="RESOURCE"&&<fieldset className={styles.fields}><legend>Resource content</legend>
      <div className={styles.grid}>{select("resourceType","Resource type",enums(["DOCUMENT","PDF","IMAGE","VIDEO","AUDIO","LINK","TEMPLATE","CHECKLIST","REFERENCE","CUSTOMER_MATERIAL"]),true)}
        <ChoiceField label="Content source" value={source} disabled={uploadBusy} onValueChange={setSource} options={[{value:"link",label:"Web link"},{value:"text",label:"Written content"},{value:"file",label:"Private file"}]}/></div>
      {values.resourceType==="CUSTOMER_MATERIAL"&&<p className={styles.hint}>Participants can share approved text or links with customers after publication. Uploaded files stay private.</p>}
      {source==="text"?area("body","Reference text",true):source==="link"?input("url","HTTPS link","url",true):<>
        <ContentUpload key={organizationId} realm={realm} base={base} organizationId={organizationId} onBusy={setUploadBusy} onUpload={file=>setValues(previous=>({...previous,privateReference:file.id,resourceType:previous.resourceType==="CUSTOMER_MATERIAL"?"CUSTOMER_MATERIAL":file.mediaType}))}/>
        {input("privateReference","Private storage reference","text",true)}{area("captions","Image caption or WebVTT captions")}{area("transcript","Audio or video transcript")}
      </>}
    </fieldset>}
    {kind==="COMMUNICATION"&&<fieldset className={styles.fields}><legend>Message</legend>{select("communicationType","Message type",enums(["ANNOUNCEMENT","OPERATIONAL_UPDATE","SOP_CHANGE","POLICY_NOTICE","TRAINING_NOTICE","MANAGER_INSTRUCTION","REMINDER","GENERAL"]),true)}{area("body","Message body",true)}{select("relatedVersionId","Related published SOP",choices.sops)}</fieldset>}
    <fieldset className={styles.fields}><legend>Publishing settings</legend><div className={styles.grid}>
      {select("priority","Priority",enums(["LOW","NORMAL","HIGH","CRITICAL"]),true)}{input("effectiveAt","Effective time (UTC)","datetime-local")}{input("reviewAt","Review time (UTC)","datetime-local")}{input("expiresAt","Expiry time (UTC)","datetime-local")}
    </div><Checkbox isSelected={!!values.requiredAck} onChange={e=>set("requiredAck",e.currentTarget.checked)}>Require acknowledgement</Checkbox></fieldset>
    <div className={styles.save}><Checkbox value="on" name="confirmed" isRequired>Confirm {command.operation==="EDIT"?"draft changes":"creation"}</Checkbox><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving…" isDisabled={!!state.success||uploadBusy}>{command.operation==="EDIT"?"Save draft":"Create draft"}</SubmitButton></div>
    {state.error&&<Feedback tone="danger">{state.error}</Feedback>}{state.success&&<Feedback tone="success" toast>{state.success}</Feedback>}
  </Form>;
}
