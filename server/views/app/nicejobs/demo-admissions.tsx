import { PlanningHeading } from "./planning-summary";
import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { opportunities } from "@demo/catalog";
import { enquiryStages } from "@demo/enquiries";
import type { DemoCommand, DemoState } from "@demo/engine";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { Button, Checkbox, Chip } from "@client/components/ui/primitives";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { Feedback } from "@client/components/ui/feedback";
import { demoCommandAction } from "@server/view-actions/ssr-function";
import type { DemoViewProps } from "./demo-finance";
import { PbaAdvisorIntake } from "./pba-demo";
import ui from "@client/app/app/nicejobs/overview.module.css";

export function trackerHref(base: string, extra: Record<string, string> = {}) {
  return base + "?" + new URLSearchParams({view:"admission-tracker", ...extra});
}

export function demoEnquiryRows(state: DemoState) {
  return state.enquiries.map(enquiry => {
    const application = state.applications.find(a => a.enquiryId === enquiry.id);
    const proof = application && state.admissions.find(a => a.applicationId === application.id);
    const status = proof?.reversal ? "Reversed" : proof ? (proof.status === "verified" ? (proof.eligible ? "Verified eligible" : "Ineligible") :
      proof.status === "pending" ? "Pending verification" : "Reversed") : application ? "Application recorded" : enquiry.stage ?? "New";
    return { enquiry, application, proof, status, closed: !!proof && proof.status !== "pending" || enquiry.stage === "Closed" };
  }).reverse();
}

function Save({ command, revision, returnTo, label, children }: {command: Partial<DemoCommand>; revision:number; returnTo:string; label:string; children?:ReactNode}) {
  return <Form action={demoCommandAction} className="nj-form"><HiddenField name="command" value={JSON.stringify(command)}/>
    <HiddenField name="revision" value={revision}/><HiddenField name="returnTo" value={returnTo}/>{children}
    <Button type="submit" color="primary"><FormPendingLabel>{label}</FormPendingLabel></Button></Form>;
}

export function DemoAdmissions({ state, base, query, revision }: DemoViewProps) {
  const rows = demoEnquiryRows(state), list = trackerHref(base);
  const cases = state.assignments.map(a => opportunities.find(o => o.id === a.opportunityId)!).filter(Boolean);
  const param = (key:string) => typeof query[key] === "string" ? String(query[key]).trim() : "";
  const stage = param("stage"), opportunity = param("opportunity"), search = param("search"), filter=param("filter");
  const filters = Object.fromEntries(Object.entries({ filter, stage, opportunity, search }).filter(([, value]) => value));
  const resultsHref = trackerHref(base, filters);
  const admissionId = param("admissionId") || param("admission");
  if (param("enquiry") || admissionId) {
    const row = rows.find(r => (!opportunity || r.enquiry.opportunityId === opportunity) && (admissionId ? r.proof?.id === admissionId : r.enquiry.id === param("enquiry")));
    if (!row) return <Feedback>Enquiry unavailable. <Link href={resultsHref}>Return to tracker</Link></Feedback>;
    const {enquiry:e, application:a, proof} = row;
    const returnTo = trackerHref(base, { ...filters, enquiry: e.id });
    return <section className={ui.page}><Link href={resultsHref}>Back to Admission Tracker</Link><header><h1 className={ui.heading}>{e.learner}</h1>
      <p>{opportunities.find(o=>o.id===e.opportunityId)?.title} · {e.id}</p><Chip size="sm">{row.status}</Chip></header>
      <section className={ui.card}><h2>Enquiry and follow-up</h2><p>{e.question}</p><p>{e.agreedContact}</p>
        {e.followupAt && <p>Scheduled for {e.followupAt.replace("T"," ")} UTC</p>}
        {proof?.reversal && <p>Verification reversed {proof.reversal.at.slice(0,10)} · {proof.reversal.reason}</p>}
        <p>Opened {e.createdAt.slice(0,10)}{e.updatedAt && " · Updated "+e.updatedAt.slice(0,10)}</p>
      </section>
      {!proof && <section className={ui.card}><h2>Update enquiry</h2><Save command={{type:"edit-enquiry",enquiryId:e.id}} revision={revision} returnTo={returnTo} label="Save enquiry">
        <TextAreaField name="question" label="Learner’s question" defaultValue={e.question} maxLength={400} isRequired/>
        <TextField name="agreedContact" label="Agreed follow-up" defaultValue={e.agreedContact} maxLength={160} isRequired/>
        <ChoiceField name="stage" label="Counselling stage" defaultValue={e.stage ?? "New"} options={enquiryStages.map(value=>({value,label:value}))} required/>
        <TextField type="datetime-local" name="followupAt" label="Scheduled time (UTC)" defaultValue={e.followupAt}/></Save></section>}
      <section className={ui.card}><h2>Application and verification</h2>
        {a ? <p>{a.id} · Submitted {a.createdAt.slice(0,10)}</p> : <p>No application recorded.</p>}
        {proof && <p>{proof.id} · {row.status}{proof.verifiedAt && " · "+proof.verifiedAt.slice(0,10)+" · "+proof.verifiedBy}</p>}
        {!proof && e.stage!=="Closed" && <Save command={{type:a?"submit-enquiry":"apply-enquiry",enquiryId:e.id}} revision={revision} returnTo={returnTo}
          label={a?"Submit to independent review":"Record application"}/>}
      </section></section>;
  }
  const q=search.toLowerCase();
  const visible=rows.filter(r=>(!stage||r.status===stage)&&(!opportunity||r.enquiry.opportunityId===opportunity)&&
    (filter!=="active"||!r.closed)&&(filter!=="completed"||r.closed)&&(!q||[r.enquiry.learner,r.enquiry.id,r.enquiry.question,r.application?.id,r.proof?.id].some(t=>t?.toLowerCase().includes(q))));
  return <section className={ui.page}><PlanningHeading title="Admission Tracker" context="Find your demo enquiries and review their admission status."/>
    {cases.length > 0 && <nav className={ui.actions} aria-label="Admission actions"><Link href="#add-enquiry">Add enquiry</Link></nav>}
    <section className={ui.card}><Form action={base} method="get" role="search" className="nj-filters"><HiddenField name="view" value="admission-tracker"/>
      <TextField type="search" name="search" maxLength={100} label="Search name, question or reference" defaultValue={search}/>
      <ChoiceField name="opportunity" label="Opportunity" defaultValue={opportunity} options={[{value:"",label:"All opportunities"},...opportunities.map(o=>({value:o.id,label:o.title}))]}/>
      <ChoiceField name="stage" label="Stage" defaultValue={stage} options={[{value:"",label:"All stages"},...[...enquiryStages,"Application recorded","Pending verification","Verified eligible","Ineligible","Reversed"].map(value=>({value,label:value}))]}/>
      <ChoiceField name="filter" label="Records" defaultValue={filter} options={[{value:"",label:"All"},{value:"active",label:"In progress"},{value:"completed",label:"Completed"}]}/>
      <Button type="submit">Search</Button><Link href={list}>Clear filters</Link></Form>
      {visible.length ? <ul>{visible.map(({enquiry:e,status})=><li key={e.id}><Link href={trackerHref(base,{...filters,enquiry:e.id})}>{e.learner}</Link> · {opportunities.find(o=>o.id===e.opportunityId)?.title} · {status}{e.followupAt && " · "+e.followupAt.replace("T"," ")+" UTC"}</li>)}</ul>
        : <p>No enquiries match this view.</p>}
      <Link href={resultsHref}>Refresh tracker</Link>
    </section>
    <section id="add-enquiry" className={ui.card}><h2>Add enquiry</h2>{cases.length ? <Save command={{type:"create-enquiry",requestId:randomUUID()}} revision={revision} returnTo={list} label="Save new enquiry">
      <p>Use fictional details in this local demo.</p>
      <ChoiceField name="opportunityId" label="Assigned opportunity" options={cases.map(o=>({value:o.id,label:o.title}))} defaultValue={cases[0].id} required/>
      <TextField name="learner" label="Fictional learner name" maxLength={70} isRequired/>
      <TextAreaField name="question" label="Learner’s question" maxLength={400} isRequired/>
      <TextField name="agreedContact" label="Agreed next contact" maxLength={160} isRequired/>
      <Checkbox name="consent" value="on" isRequired>The learner agreed to this follow-up.</Checkbox></Save>
      : <Link href={base+"?view=opportunities"}>Review opportunities and accept an assignment</Link>}</section>
    {cases.some(o => o.id === "aira") && (!opportunity || opportunity === "aira") && <PbaAdvisorIntake open={query.pbaEntry === "manual"} receipt={query.pbaSaved}/>}
  </section>;
}
