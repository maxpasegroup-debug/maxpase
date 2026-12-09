"use client";

import { useActionState, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { Checkbox, Radio, RadioGroup } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Image } from "@client/components/ui/media";
import { submitPbaDemo } from "@server/view-actions/ssr-function";
import { callTimes, pbaDemoAdvisor, type PbaEntryMethod } from "@server/services/demo/pba-template";
import styles from "./pba.module.css";

export function PbaApplicationForm({ referral, firstName, invalidReferral }: { referral: string | null; firstName?: string; invalidReferral: boolean }) {
  return <main className={styles.page}>
    <div className={styles.layout}>
      <aside className={styles.cover} aria-label="AIRA Startup Skool">
        <Image src="/images/nicejobs-student-at-desk.jpg" alt="" fill priority sizes="(max-width: 760px) 100vw, 42vw" />
        <div className={styles.brand}>AIRA <span>Startup Skool</span></div>
        <div className={styles.programme}>PBA <span>Programme admissions</span></div>
      </aside>
      <section className={styles.content}>
        <p className={styles.demo}>Local demo · Use fictional contact details</p>
        {invalidReferral ? <><h1>Check your referral link</h1><p>Ask your Academic Advisor to share the PBA demo link again.</p></> :
          firstName ? <div role="status"><Check size={32} aria-hidden="true"/><h1>Thanks, {firstName}.</h1>
            <p>We’ve received your PBA application. Our admissions team will contact you during your preferred time.</p></div> :
            <PbaIntakeForm referral={referral}/>}
      </section>
    </div>
  </main>;
}

export function ManualPbaForm({ method, savedName }: { method: "advisor" | "admin"; savedName?: string }) {
  return <>{savedName && <p role="status">Application saved for {savedName}.</p>}
    <PbaIntakeForm method={method} referral={null}/></>;
}

function PbaIntakeForm({ referral, method = "student" }: { referral: string | null; method?: PbaEntryMethod }) {
  const manual = method !== "student";
  const [result, action, pending] = useActionState(submitPbaDemo.bind(null, referral, method), {});
  const [fullName, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [time, setTime] = useState("");
  const [consent, setConsent] = useState(false);
  const [advisor, setAdvisor] = useState("");
  return <>
    {!manual && <><h1>Apply to AIRA Startup Skool</h1><p>Interested in the PBA programme? Leave your details and our admissions team will contact you.</p></>}
    <Form action={action} className={styles.form} aria-label={manual ? "Enter a PBA application manually" : "PBA application"}>
      <TextField label="Full name" name="fullName" autoComplete={manual ? "off" : "name"} maxLength={120} isRequired value={fullName} onValueChange={setName}/>
      <div className={styles.contacts}>
        <TextField label="Mobile number" name="mobile" type="tel" autoComplete={manual ? "off" : "tel"} maxLength={30} isRequired value={mobile} onValueChange={setMobile}/>
        <TextField label="Email address (optional)" name="email" type="email" autoComplete={manual ? "off" : "email"} maxLength={254} value={email} onValueChange={setEmail}/>
      </div>
      <RadioGroup name="callTime" label="Preferred time for a call" orientation="horizontal" isRequired value={time} onValueChange={setTime}>
        {callTimes.map(slot => <Radio key={slot} value={slot}>{slot}</Radio>)}
      </RadioGroup>
      {method === "admin" && <TextField label="Advisor code (optional)" name="advisorCode" value={advisor} onValueChange={setAdvisor}
        maxLength={64} description={"Use the code from the advisor’s link, or " + pbaDemoAdvisor + " for the sample advisor."}/>}
      <Checkbox name="consent" value="yes" isRequired isSelected={consent} onValueChange={setConsent}>
        {manual ? "The student agreed to be contacted about this PBA application." : "I agree to be contacted about my PBA application."}
      </Checkbox>
      {result.error && <Feedback tone="danger">{result.error}</Feedback>}
      <SubmitButton pending={pending} pendingLabel="Saving…" color={method === "admin" ? "primary" : undefined} className={method === "admin" ? styles.adminSubmit : styles.submit} endContent={<ArrowRight size={17} aria-hidden="true"/>}>
        {manual ? "Save application" : "Submit application"}
      </SubmitButton>
    </Form>
  </>;
}
