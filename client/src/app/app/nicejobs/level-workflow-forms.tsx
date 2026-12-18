"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Link2, Send } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Checkbox, Radio, RadioGroup } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { saveLevelLead } from "@server/view-actions/ssr-function";
import { ResourceShare } from "./resource-share";
import { Anchor } from "@client/components/ui/navigation";
import { HeaderThemeSwitch, useAppearanceMode, useWorkspaceAppearanceControls } from "@client/components/ui/appearance";
import s from "./level-workflow.module.css";

function Command({ operation, fields, children, label, quiet }: {
  operation: string; fields?: Record<string, string | number>; children?: ReactNode; label: ReactNode; quiet?: boolean;
}) {
  const [result, action, pending] = useActionState(saveLevelLead, {});
  const router = useRouter();
  useEffect(() => { if (result.message && operation !== "enquire") router.refresh(); }, [operation, result, router]);
  if (result.message && operation === "enquire") return <Feedback tone="success">{result.message}</Feedback>;
  return <Form className="nj-form" action={action}>
    <HiddenField name="operation" value={operation}/>
    {Object.entries(fields ?? {}).map(([key, value]) => <HiddenField key={key} name={key} value={value}/>)}
    {children}
    <SubmitButton pending={pending} color="primary" variant={quiet ? "flat" : "solid"} pendingLabel="Saving…">{label}</SubmitButton>
    {result.error && <Feedback tone="danger">{result.error}</Feedback>}
    {result.message && <Feedback tone="success">{result.message}</Feedback>}
  </Form>;
}
export function RequestAdmission({ id, revision, jobKey }: { id: string; revision: number; jobKey: string }) {
  return <Command operation="requestAdmission" fields={{ id, revision, jobKey }} quiet label={<>Submit for verification <ArrowRight size={16}/></>}>
    <small>Submit once the student has enrolled. Contact details are locked during review.</small>
  </Command>;
}
export function AdmissionDecision({ id, revision, jobKey }: { id: string; revision: number; jobKey: string }) {
  const [decision, setDecision] = useState("");
  return <Command operation="reviewAdmission" fields={{ id, revision, jobKey }} label="Save decision">
    <RadioGroup label="Decision" name="decision" isRequired orientation="horizontal" value={decision || null} onValueChange={setDecision}>
      <Radio value="verify">Verify admission</Radio>
      <Radio value="return">Return for correction</Radio>
    </RadioGroup>
    {decision === "verify" && <TextField name="reference" label="Official admission reference" maxLength={100} isRequired/>}
    <TextAreaField name="note" label="Feedback for the participant" maxLength={500} isRequired={decision === "return"}
      placeholder={decision === "return" ? "Explain what to correct before resubmitting" : "Optional feedback"}/>
  </Command>;
}
export function MilestoneForm({ jobKey }: { jobKey: string }) {
  return <Command operation="milestone" fields={{ jobKey }} label="Publish milestone">
    <div className={s.grid}>
      <TextField name="days" label="Time limit in days" type="number" min={1} max={3650} isRequired/>
      <TextField name="admissions" label="Verified admissions" type="number" min={1} isRequired/>
      <TextField name="amount" label="Bonus amount (₹)" inputMode="decimal" maxLength={14} isRequired/>
    </div>
    <small>Each target pays once per participant. The window begins with the first lead or the publication date, whichever comes later.</small>
  </Command>;
}
export function ReferralCard({ jobKey, path, title, token }: { jobKey: string; path: string; title: string; token?: string }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const url = token && origin ? origin + path + "/enquire?ref=" + encodeURIComponent(token) : "";
  return <section className={s.share}>
    <div className={s.heading}><Link2 size={20}/><h2>Your referral link</h2></div>
    <p>Share this enquiry form with interested students. Their details will appear in My Leads for this job.</p>
    {url && <>
      <Anchor className={s.link} href={url} target="_blank" rel="noopener noreferrer">{url}</Anchor>
      <ResourceShare referral label="Share enquiry form" material={{ title, text: "Interested in " + title + "? Leave your details and we’ll get in touch.", url }}/>
    </>}
    {!token ? <Command operation="share" fields={{ jobKey }} label="Create referral link"/> :
      <details><summary>Replace link</summary><p>The previous link will stop accepting enquiries.</p>
        <Command operation="rotate" fields={{ jobKey }} quiet label="Replace and disable old link"/></details>}
  </section>;
}
export function EnquiryHeader() {
  const mode = useAppearanceMode();
  useWorkspaceAppearanceControls(mode);
  return <header className={s.split}><strong>Nice Jobs · AIRA Skill City</strong><HeaderThemeSwitch label="Dark mode"/></header>;
}
export function EnquiryForm({ token }: { token: string }) {
  return <Command operation="enquire" fields={{ token }} label={<><Send size={16}/> Request a call</>}>
    <TextField label="Your name" name="name" maxLength={120} isRequired/>
    <TextField label="Phone number" name="phone" type="tel" placeholder="+91" maxLength={40} isRequired/>
    <Checkbox name="consent" value="on" isRequired>I agree to share my details with the referring advisor and receive a follow-up about this programme.</Checkbox>
    <small className={s.heading}><CheckCircle2 size={16}/>This enquiry does not confirm admission.</small>
  </Command>;
}
