import { Check, Circle, Minus } from "lucide-react";
import styles from "./applicant-applications.module.css";

type Journey = {
  status: string; applicationId?: string | null; submittedAt?: Date | null; eligibility: string; screening: string; orientation: boolean | null; policies: boolean | null;
  interviewRequired: boolean | null; interviewCompleted: boolean; offerIssued: boolean; offerAccepted: boolean;
  offerExpired: boolean; enrollment: string | null; programme: { durationDays: number; dayMode: string; timezone: string; jobVersion: number } | null;
  guided?: boolean; archived?: boolean; assigned?: boolean; automaticMatch?: boolean;
};

export function CandidateJourney(props: Journey) {
  const { status, guided, archived, assigned, automaticMatch, programme } = props;
  const ended = archived || ["REJECTED", "WITHDRAWN", "CLOSED", "OFFER_DECLINED"].includes(status);
  const steps: { name: string; done: boolean; detail?: string }[] = [];
  if (!automaticMatch) {
    steps.push({ name: guided ? "Short application" : "Application", done: !!(props.applicationId || props.submittedAt) });
    if (guided) steps.push({ name: "Orientation invitation", done: !!props.applicationId });
    if (props.orientation !== null) steps.push({ name: "Role orientation", done: props.orientation });
    if (props.policies !== null) steps.push({ name: "Policy acknowledgement", done: props.policies });
    if (guided) steps.push({ name: "Detailed application", done: !!props.offerIssued || !!props.submittedAt });
    steps.push({ name: "Eligibility and screening", done: props.eligibility === "ELIGIBLE" && props.screening === "PASSED" });
    if (props.interviewRequired) steps.push({ name: "Interview", done: props.interviewCompleted });
  } else {
    steps.push({ name: "Profile requirements matched", done: true });
  }
  steps.push({ name: "Job offer", done: props.offerAccepted, detail: props.offerAccepted ? "Accepted" : props.offerExpired ? "Expired" : props.offerIssued ? "Issued" : undefined });
  steps.push({ name: "Job assignment", done: !!assigned, detail: assigned ? "Active" : undefined });
  if (props.enrollment) steps.push({ name: "Training enrollment", done: props.enrollment !== "CANCELLED", detail: props.enrollment === "CANCELLED" ? "Cancelled" : "Enrolled" });
  const firstPending = ended ? -1 : steps.findIndex(step => !step.done);
  const complete = steps.filter(step => step.done).length;
  function row(step: typeof steps[number], index: number) {
    const current = index === firstPending;
    const Icon = step.done ? Check : ended ? Minus : Circle;
    return <li key={step.name} data-state={step.done ? "done" : current ? "current" : "waiting"} aria-current={current ? "step" : undefined}>
      <i><Icon size={13} aria-hidden="true"/></i><strong>{step.name}</strong>
      <span>{step.detail ?? (step.done ? "Complete" : ended ? "Incomplete" : current ? "In progress" : "Upcoming")}</span>
    </li>;
  }
  return <section className={styles.journey} aria-labelledby="journey-heading">
    <header><h2 id="journey-heading">Your application journey</h2><span>{complete} of {steps.length} complete</span></header>
    <ol>{steps.map((step, index) => (!ended || step.done || step.detail) && row(step, index))}</ol>
    {ended && steps.some(step => !step.done && !step.detail) && <details className={styles.remainingSteps}>
      <summary>View unfinished steps</summary>
      <ol>{steps.map((step, index) => !step.done && !step.detail && row(step, index))}</ol>
    </details>}
    {programme && <p>Training runs for {programme.durationDays} {programme.dayMode === "WORKING" ? "working" : "calendar"} days · {programme.timezone}</p>}
  </section>;
}
