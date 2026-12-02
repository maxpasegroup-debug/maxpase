import { describe,expect,it } from "vitest";
import { seedScenario } from "@demo/scenarios";
import { applyCommand } from "@demo/engine";
import { demoAgreementForTask } from "@demo/agreements";
import { participantCommand } from "../services/demo/participant-command";
import { independentReviewer } from "../services/nicejobs/independent-review";
import { acceptedOfferEvidence, matchesAcceptedOffer } from "../services/nicejobs/offer-acceptance";
import { customerMaterial } from "../services/nicejobs/customer-material";
import { linkUrl } from "../services/nicejobs/referrals";
import { allowsAdditionalAssignment } from "../services/nicejobs/employee";
import { leadCommand } from "../services/nicejobs/lead-input";

const create={type:"create-enquiry",opportunityId:"aira",learner:"Fictional learner",question:"Which session is available?",agreedContact:"Saturday afternoon",requestId:"sample",consent:true} as const;
function posted(cmd:Record<string,unknown>,fields:Record<string,string>={}) {
  const form=new FormData();form.set("command",JSON.stringify(cmd));
  for(const [key,value] of Object.entries(fields))form.set(key,value);
  return participantCommand(form);
}
describe("enquiry intake, assignment terms and review boundaries",()=>{
  it("records one consent-based enquiry per opportunity and routes the selected application to independent review",()=>{
    let state=seedScenario("both-active");
    state=applyCommand(state,create);
    expect(applyCommand(state,create)).toBe(state);
    const row=state.enquiries.at(-1)!;
    expect(()=>applyCommand(state,{...create,learner:" FICTIONAL  learner ",requestId:"second"})).toThrow(/already/);
    expect(()=>applyCommand(state,{...create,opportunityId:"nidus",consent:false})).toThrow(/permission/);
    expect(()=>applyCommand(state,{...create,requestId:"third",learner:"person@example.com"})).toThrow(/fictional/);
    expect(()=>applyCommand(seedScenario("new"),create)).toThrow(/accepted assignment/);
    state=applyCommand(state,{type:"edit-enquiry",enquiryId:row.id,question:"What should I prepare?",agreedContact:"Saturday morning",stage:"Counselling",followupAt:"2026-12-05T09:00"});
    expect(state.enquiries.at(-1)).toMatchObject({stage:"Counselling",followupAt:"2026-12-05T09:00"});
    expect(()=>applyCommand(state,{type:"submit-enquiry",enquiryId:row.id})).toThrow(/application/);
    state=applyCommand(state,{type:"apply-enquiry",enquiryId:row.id});
    state=applyCommand(state,{type:"submit-enquiry",enquiryId:row.id});
    const application=state.applications.find(a=>a.enquiryId===row.id)!;
    expect(state.admissions.find(a=>a.applicationId===application.id)).toMatchObject({status:"pending",verifiedBy:null});
    expect(applyCommand(state,{type:"submit-enquiry",enquiryId:row.id})).toBe(state);
    expect(()=>applyCommand(state,{type:"edit-enquiry",enquiryId:row.id,question:"Edit",agreedContact:"Now",stage:"New"})).toThrow(/independent review/);
  });
  it("rejects reviewer commands and stale or unchecked terms at the participant action",()=>{
    const taskId="l2-m06-t1",command={type:"complete-task",taskId},agreement=demoAgreementForTask(taskId)!;
    expect(()=>posted({type:"verify-admission",admissionId:"sample"})).toThrow();
    expect(()=>posted({type:"reverse-admission",admissionId:"sample",reason:"test"})).toThrow();
    expect(()=>posted(command,{answer:"accept",agreementVersion:"old"})).toThrow(/current version/);
    expect(()=>posted(command,{agreementVersion:agreement.version})).toThrow(/accept/);
    expect(posted(command,{agreementVersion:agreement.version,answer:"accept"})).toEqual({...command,answer:"accept"});
    const state=seedScenario("aira-one");
    expect(state.assignments[0]).toMatchObject({version:agreement.version,acceptedBy:state.participantId,terms:agreement.terms});
  });
  it("permits a second assignment only for the published AIRA to Nidus journey",()=>{
    const rule = {sourceCode:"JOB-001" as const, requireReadiness:true, verifiedAdmissions:3};
    expect(allowsAdditionalAssignment("JOB-DCM","JOB-001",rule)).toBe(true);
    expect(allowsAdditionalAssignment("JOB-DCM","JOB-001",null)).toBe(false);
    expect(allowsAdditionalAssignment("JOB-001","JOB-001",rule)).toBe(false);
    expect(allowsAdditionalAssignment("OTHER","JOB-001",rule)).toBe(false);
    expect(allowsAdditionalAssignment("JOB-DCM","OTHER",rule)).toBe(false);
  });
  it("binds an acceptance to its immutable issued text and version, preserving historical accepted events",()=>{
    const offer={reference:"offer-2",number:2,snapshot:'{"terms":"A"}',status:"ACCEPTED",acceptedAt:new Date()};
    const record={offerReference:offer.reference,number:offer.number,status:"ACCEPTED"};
    const saved=JSON.stringify({...record,...acceptedOfferEvidence(offer)});
    expect(matchesAcceptedOffer(saved,offer)).toBe(true);
    expect(matchesAcceptedOffer(saved,{...offer,snapshot:'{"terms":"B"}'})).toBe(false);
    expect(matchesAcceptedOffer(saved,{...offer,reference:"offer-1"})).toBe(false);
    expect(matchesAcceptedOffer(saved,{...offer,number:1})).toBe(false);
    expect(matchesAcceptedOffer(saved,{...offer,status:"WITHDRAWN"})).toBe(false);
    expect(matchesAcceptedOffer(JSON.stringify({...record,acceptedOfferTerms:false}),offer)).toBe(false);
    expect(matchesAcceptedOffer(JSON.stringify(record),offer)).toBe(true);
  });
  it("adds the issued referral token once and preserves the approved HTTPS destination",()=>{
    const url = new URL(linkUrl("https://example.invalid/learn?program=PBA","fixture-ref"));
    expect(url.origin).toBe("https://example.invalid");
    expect(url.searchParams.get("program")).toBe("PBA");
    expect(url.searchParams.getAll("ref")).toEqual(["fixture-ref"]);
    expect(()=>linkUrl("https://example.invalid/learn?ref=other","mine")).toThrow();
    expect(()=>linkUrl("http://example.invalid/learn","mine")).toThrow();
  });
  it("shares only current reviewed customer-facing material from a published version",()=>{
    const now=new Date("2026-11-23T08:00:00Z");
    const v={status:"PUBLISHED",current:true,resourceType:"CUSTOMER_MATERIAL",visibility:"WORKER",reviewedAt:now,publishedAt:now,
      expiresAt:null,title:"Program FAQ",body:"Request an appointment.",url:null,privateReference:null};
    expect(customerMaterial(v,now)).toMatchObject({text:v.body});
    for (const patch of [{status:"DRAFT"},{reviewedAt:null},{publishedAt:null},{privateReference:"internal-document"},
      {current:false},{expiresAt:now},{visibility:"MANAGER"},{resourceType:"TRAINING"}])
      expect(customerMaterial({...v,...patch},now)).toBeNull();
  });
  it("derives the live contact identity from normalized phone and blocks owner impersonation and reviewer conflicts",()=>{
    const command={operation:"CREATE_OWN",assignmentId:"owned",policyId:"policy",name:"Learner",phone:"+91 98765 43210",notes:"Asked about the programme",consent:true,confirmed:true,idempotencyKey:"a2ef1c1a-739f-4153-a8ca-9cc52bf441aa"};
    expect(leadCommand.parse(command)).toMatchObject({phone:"+919876543210"});
    expect(leadCommand.safeParse({...command,workerAssignmentId:"other"}).success).toBe(false);
    expect(leadCommand.safeParse({...command,consent:false}).success).toBe(false);
    expect(independentReviewer("reviewer","recorder","beneficiary")).toBe(true);
    expect(independentReviewer("beneficiary","recorder","beneficiary")).toBe(false);
    expect(independentReviewer(null,"recorder","beneficiary")).toBe(false);
  });
});
