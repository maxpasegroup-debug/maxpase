"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { Feedback } from "@client/components/ui/feedback";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Checkbox } from "@client/components/ui/primitives";
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormConfiguration, Answers } from "@server/services/nicejobs/application-configuration";
import { matches } from "@server/services/nicejobs/application-configuration";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";

export function OnboardingCommand({ realm, own, command, label, form, evidence, management, review, readiness, assessment, atDay30, assign, reviewers = [], report, trainingControl, controlDecision, reminder, programmeVersions=[] }: { realm: string; own: boolean; command: Record<string, unknown>; label: string; form?: FormConfiguration | null; evidence?: boolean; management?: boolean; review?: boolean; readiness?: boolean; assessment?: boolean; atDay30?: boolean; assign?: "OJT" | "READINESS"; reviewers?: { id: string; name: string }[]; report?:{date:string;previousId?:string}; trainingControl?:"PAUSE"|"RESUME"|"EXTEND"|"PROGRAMME_CHANGE"; controlDecision?:boolean; reminder?:boolean;programmeVersions?:{id:string;title:string;number:number}[] }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Answers>({});
  const [outcome,setOutcome]=useState("");
  const saved = useRef(false);
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, fields: FormData) => {
    saved.current = false;
    const data: Record<string, unknown> = { ...command };
    for(const key of [...(trainingControl==="EXTEND"?["dueAt"]:[]),...(reminder?["remindAt"]:[])])if(!Number.isFinite(new Date(String(fields.get(key))).getTime()))return {error:"Choose a valid date and time."};
    if (form) data.answers = Object.fromEntries(form.fields.filter(f => !f.when || matches(f.when, answers)).filter(f => answers[f.key] !== undefined).map(f => [f.key, answers[f.key]]));
    else if (!management && !["ENROLL", "START_ORIENTATION", "FINISH_ORIENTATION", "START_OJT", "REQUEST_READINESS", "DAILY_REPORT"].includes(String(command.operation)) && !evidence) data.acknowledged = true;
    if(report)data.report={date:report.date,notes:fields.get("notes"),blocker:fields.get("blocker"),nextPractice:fields.get("nextPractice"),...(report.previousId?{supersedesSubmissionId:report.previousId,correctionReason:fields.get("correctionReason")}: {})};
    if (evidence) data.evidence = { text: String(fields.get("evidence") ?? "") };
    if (management) { data.reason = fields.get("reason"); if (fields.get("feedback")) data.feedback = fields.get("feedback"); }
    if (atDay30) data.cycleReview = { direction: fields.get("direction"), nextMonth: fields.get("nextMonth") };
    if (review || readiness) data.outcome = fields.get("outcome");
    if (assign) { data.reviewerUserId = fields.get("reviewerUserId"); data.reviewerKind = assign; }
    if(trainingControl)data.control={kind:trainingControl,...(trainingControl==="EXTEND"?{progressId:command.progressId,dueAt:new Date(String(fields.get("dueAt"))).toISOString()}:trainingControl==="PROGRAMME_CHANGE"?{versionId:fields.get("targetVersionId")}:{})};
    if(trainingControl==="EXTEND")delete data.progressId;
    if(controlDecision)data.controlDecision={proposalId:command.proposalId,decision:fields.get("controlDecision")};
    if(controlDecision)delete data.proposalId;
    if(reminder)data.reminder={recipient:fields.get("recipient"),remindAt:new Date(String(fields.get("remindAt"))).toISOString(),message:fields.get("message")};
    fields.set("operation", "ONBOARDING"); fields.set("command", JSON.stringify(data)); fields.set("own", String(own));
    const result = await applicationAction(s, fields);
    saved.current = Boolean(result.success);
    if (result.success) router.refresh();
    return result;
  }, {});
  return <div onResetCapture={event => {
      // React resets action forms even when the server returns a validation error.
      if (!saved.current) { event.preventDefault(); event.stopPropagation(); }
    }}><ConfirmationForm action={action} className="nj-form" aria-busy={pending}
      prompt={realm === "jobs" && command.operation === "CANCEL" ? "Cancel this enrollment and stop its training activities?" : undefined}
      confirmLabel="Cancel enrollment"><HiddenField name="realm" value={realm} />
    {form?.fields.filter(f => !f.when || matches(f.when, answers)).map(f => <div key={f.key} className="nj-field">{f.type === "SELECT" || f.type === "BOOLEAN" ? <ChoiceField required={f.required} value={String(answers[f.key] ?? "")} label={<>{f.label}{f.required ? " *" : ""}</>} onValueChange={selectedValue => setAnswers({ ...answers, [f.key]: f.type === "BOOLEAN" ? selectedValue === "true" : selectedValue })}
      options={[{ value: "", label: "Select" }, ...(f.type === "BOOLEAN" ? ["true", "false"] : f.options ?? []).map(o => ({ label: o }))]} /> : f.type === "MULTI_SELECT" ? <ChoiceField multiple required={f.required} value={Array.isArray(answers[f.key]) ? answers[f.key] as string[] : []} label={<>{f.label}{f.required ? " *" : ""}</>} onValueChange={(_value, selectedValues) => setAnswers({ ...answers, [f.key]: selectedValues })}
      options={(f.options?.map(o => ({ label: o }))) ?? []} /> : <TextField isRequired={f.required} type={f.type === "NUMBER" ? "number" : f.type === "DATE" ? "date" : f.type === "EMAIL" ? "email" : "text"} maxLength={4000} value={String(answers[f.key] ?? "")} onChange={e => setAnswers({ ...answers, [f.key]: f.type === "NUMBER" && e.target.value !== "" ? Number(e.target.value) : e.target.value })} label={<>{f.label}{f.required ? " *" : ""}</>} />}</div>)}
    {evidence && <TextAreaField name="evidence" isRequired maxLength={4000} label="Practice evidence" />}
    {trainingControl==="EXTEND" && <TextField name="dueAt" type="datetime-local" isRequired label="New deadline (device local time)" />}
    {trainingControl==="PROGRAMME_CHANGE" && <ChoiceField name="targetVersionId" required label="Approved target programme"
      options={[{ value: "", label: "Select a reviewed version" }, ...programmeVersions.map(v=>({ value: v.id, label: `${v.title} / v${v.number}` }))]} />}
    {controlDecision && <ChoiceField name="controlDecision" required label="Independent decision"
      options={[{ value: "", label: "Select" }, { value: "APPROVED", label: "Approve" }, { value: "REJECTED", label: "Reject" }]} />}
    {reminder && <><ChoiceField name="recipient" required label="Recipient"
      options={[{ value: "CANDIDATE", label: "Participant" }, { value: "OJT_REVIEWER", label: "Assigned trainer" }, { value: "READINESS_REVIEWER", label: "Assigned readiness reviewer" }]} /><TextField name="remindAt" type="datetime-local" isRequired label="Reminder time (device local time)" /><TextAreaField name="message" isRequired maxLength={1000} label="Internal reminder message" /></>}
    {(trainingControl || controlDecision) && <TextAreaField name="feedback" isRequired maxLength={1000} label="Participant-visible guidance" />}
    {report && <><p>Report date: {report.date}</p><TextAreaField name="notes" isRequired maxLength={4000} label="What did you learn or practise?" /><TextAreaField name="blocker" maxLength={2000} label="Where do you need help?" /><TextAreaField name="nextPractice" maxLength={2000} label="Next practice" />{report.previousId && <TextAreaField name="correctionReason" isRequired maxLength={1000} label="Correction reason" />}</>}
    {assign && <ChoiceField name="reviewerUserId" required label="Reviewer"
      options={[{ value: "", label: "Select an authorized reviewer" }, ...reviewers.map(r => ({ value: r.id, label: r.name }))]} />}
    {(review || readiness) && <ChoiceField name="outcome" required label="Decision" onValueChange={selectedValue => setOutcome(selectedValue)}
      options={[{ value: "", label: "Select" }, ...(readiness ? ["READY", "NOT_READY", "NEEDS_REVIEW"] : assessment ? ["PASS", "FAIL", "NEEDS_REVIEW"] : ["APPROVED", "REWORK_REQUIRED", "REJECTED"]).map(o => ({ value: o, label: o.replaceAll("_", " ") }))]} />}
    {atDay30 && <><ChoiceField name="direction" required label="Day 30 recommendation"
      options={[{ value: "", label: "Choose" }, { value: "CONTINUE", label: "Continue" }, { value: "COACHING", label: "Continue with coaching" }, { value: "EXIT", label: "Exit" }]} /><TextAreaField name="nextMonth" isRequired minLength={3} maxLength={1000} label="Next month’s plan or exit next steps" /></>}
    {management && <><TextAreaField name="reason" isRequired maxLength={1000} label="Private decision reason" />{(review || readiness) && <TextAreaField name="feedback" isRequired={review && ["REWORK_REQUIRED","REJECTED","FAIL","NEEDS_REVIEW"].includes(outcome)} maxLength={1000} label="Feedback / rework instructions" />}</>}
    <Checkbox isRequired isDisabled={pending || !!state.success}>Confirm {label.toLowerCase()}</Checkbox>
    <SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>{label}</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </ConfirmationForm></div>;
}
