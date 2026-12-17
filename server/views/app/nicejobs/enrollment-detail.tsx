import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { OnboardingCommand } from "@client/app/app/nicejobs/onboarding-form";
import { TrainingToday } from "@client/app/app/nicejobs/training-today";
import { TrainingManagement } from "@client/app/app/nicejobs/training-management";
import { ContentPreview } from "@client/app/app/nicejobs/content-preview";
import type { onboardingService } from "@server/services/nicejobs/onboarding";
import { TrainingProgress, TrainingStatus, trainingLabel } from "./enrollment-list";
import styles from "@client/app/app/nicejobs/enrollments.module.css";

type Detail = Awaited<ReturnType<typeof onboardingService.detail>>;
type Context = {
  detail: Detail; own: boolean; realm: string; base: string;
  href: (changes: Record<string, string | undefined>) => string;
  command: (operation: string, extra?: Record<string, unknown>) => Record<string, unknown>;
};


type WorkflowContext = Pick<Context, "detail" | "realm" | "command">;
type Command = Context["command"];

export function enrollmentPhaseAction(d: Detail, own: boolean, realm: string, command: Command) {
  if (!own) return null;
  let operation: string, label: string;
  if (d.status === "NOT_STARTED" && d.orientation.configured) {
    operation = "START_ORIENTATION"; label = "Start orientation";
  } else if (d.status === "ORIENTATION" && !d.orientationCompleted && d.orientation.configured && d.orientation.completed === d.orientation.required) {
    operation = "FINISH_ORIENTATION"; label = "Finish orientation";
  } else if (d.status === "ORIENTATION" && d.orientationCompleted && d.ojt.configured) {
    operation = "START_OJT"; label = "Start OJT";
  } else return null;
  return <OnboardingCommand key={d.revision} realm={realm} own command={command(operation)} label={label}/>;
}

export function enrollmentReadinessAction(d: Detail, own: boolean, realm: string, command: Command) {
  if (d.permissions.decide && d.status === "READINESS_REVIEW") {
    return <OnboardingCommand realm={realm} own={false} command={command("DECIDE_READINESS")} label="Save readiness decision" management readiness/>;
  }
  const checks = d.checks;
  if (own && d.status === "OJT" && checks.trainingControl === "ACTIVE" && checks.orientation === "PASS" && checks.ojt === "PASS"
    && ["PASS", "NOT_REQUIRED"].includes(checks.assessment) && ["PASS", "NOT_REQUIRED"].includes(checks.duration)
    && checks.readiness === "CONFIGURED" && checks.reviewer === "ASSIGNED") {
    return <OnboardingCommand realm={realm} own command={command("REQUEST_READINESS")} label="Request readiness review"/>;
  }
  return null;
}

export function EnrollmentFollowUp({ detail: d, realm, command }: WorkflowContext) {
  if (!d.permissions.manage || ["READY","CANCELLED"].includes(d.status)) return null;
  return <Disclosure title="Onboarding follow-up">
    <OnboardingCommand realm={realm} own={false} command={command("REMIND")} label="Send reminder" management/>
    {["NOT_READY","READINESS_REVIEW"].includes(d.status) && <OnboardingCommand realm={realm} own={false} command={command("REOPEN")} label="Reopen OJT" management/>}
    <OnboardingCommand realm={realm} own={false} command={command("CANCEL")} label="Cancel onboarding" management/>
  </Disclosure>;
}

export function EnrollmentTeamControls({ detail: d, realm, base, href, command, reviewerSearch }: WorkflowContext
  & Pick<Context, "base" | "href"> & { reviewerSearch?: string }) {
  const searchUrl = href({ reference: d.reference, reviewerSearch: undefined });
  const open = !["READY", "CANCELLED"].includes(d.status);
  return <>
    {(d.permissions.assign || d.permissions.manage) && <Form method="get" action={base} className="nj-filters">
      {Array.from(new URLSearchParams(searchUrl.split("?")[1])).map(([key, value]) => <HiddenField key={key} name={key} value={value}/>)}
      <TextField name="reviewerSearch" maxLength={120} defaultValue={reviewerSearch} label="Find trainer or reviewer"/>
      <Button type="submit" color="primary" className="button">Search reviewers</Button>
    </Form>}
    {d.nextReviewers && <Anchor href={href({ reference: d.reference, reviewersAfter: d.nextReviewers })}>More trainers</Anchor>}
    {d.nextReadinessReviewers && <Anchor href={href({ reference: d.reference, readinessAfter: d.nextReadinessReviewers })}>More readiness reviewers</Anchor>}
    {open && d.permissions.assign && <Disclosure title="Assign trainer or mentor">
      <OnboardingCommand realm={realm} own={false} command={command("ASSIGN_REVIEWER")} label="Assign reviewer" management assign="OJT" reviewers={d.reviewerChoices}/>
    </Disclosure>}
    {open && d.permissions.manage && <Disclosure title="Assign readiness reviewer">
      <OnboardingCommand realm={realm} own={false} command={command("ASSIGN_REVIEWER")} label="Assign readiness reviewer" management assign="READINESS" reviewers={d.readinessChoices}/>
    </Disclosure>}
  </>;
}

export function ActivityActions({ detail:d, realm, own, command, item:p }: WorkflowContext & { own:boolean; item:Detail["progress"][number] }) {
  return <>
    {p.actionable && (!p.privateContent || !!p.resource) && <OnboardingCommand key={`${p.id}:${d.revision}`} realm={realm} own
      command={command(p.phase === "ORIENTATION" ? "COMPLETE_LESSON" : p.phase === "ASSESSMENT" ? "SUBMIT_ASSESSMENT" : "SUBMIT_ACTIVITY", { progressId:p.id })}
      label={p.form ? "Submit assessment" : p.evidenceRequired ? "Submit evidence" : "Complete requirement"} form={p.form} evidence={!!p.evidenceRequired}/>}
    {!own && d.permissions.manage && d.control.extensionAllowed && p.phase === "OJT" && !p.complete && p.dueAt
      && ["ORIENTATION","OJT","NOT_READY"].includes(d.status) && <Disclosure title="Request deadline extension">
        <OnboardingCommand realm={realm} own={false} command={command("PROPOSE_CONTROL",{progressId:p.id})}
          label="Request extension" management trainingControl="EXTEND"/></Disclosure>}
  </>;
}

function Requirement({ item: p, detail: d, realm, own, base, command }: Context & { item: Detail["progress"][number] }) {
  return <article className={styles.requirement} id={`training-${p.id}`} tabIndex={-1}>
    <header><span>{trainingLabel(p.phase)}{p.contentType && ` · ${trainingLabel(p.contentType)}`}</span>
      <TrainingStatus value={p.status === "SUBMITTED" ? "AWAITING_REVIEW" : p.status}/></header>
    <h3>{p.dayNumber ? `Day ${p.dayNumber} · ` : ""}{p.title}</h3>
    {p.milestone && <strong>Milestone assessment</strong>}
    {p.learningText && <p>{p.learningText}</p>}
    {p.text && <p>{p.text}</p>}
    {p.expectedOutcome && <p><strong>Expected outcome</strong> · {p.expectedOutcome}</p>}
    {p.evidenceRequirements && <p><strong>Evidence required</strong> · {p.evidenceRequirements}</p>}
    {p.opensAt && p.opensAt > new Date() && <p>Opens {p.scheduledDate} · {p.timezone}</p>}
    {p.dueAt && <p>Due <time dateTime={p.dueAt.toISOString()}>{p.dueAt.toLocaleString("en-IN", {timeZone: p.timezone, dateStyle: "medium", timeStyle: "short"})}</time> · {p.timezone}</p>}
    {p.overdue && <p><TrainingStatus value="OVERDUE"/></p>}
    {p.lockReason && <p>{p.lockReason}</p>}
    {p.link && <ResourceMedia src={p.link} title={p.title} type={p.contentType}/>}{p.link && <Anchor href={p.link} target="_blank" rel="noreferrer noopener">Open lesson</Anchor>}
    {p.resource && <ContentPreview realm={realm} base={base} versionId={p.resource.id} management={!own}
      applicationReference={own ? d.reference : undefined} filename={p.resource.file.filename} mime={p.resource.file.mime}
      captions={p.resource.captions} transcript={p.resource.transcript}/>}
    {p.privateContent && !p.resource && <p>Contact your trainer for access to this material.</p>}
    {p.practiceMinutes != null && <p>Practice time · {p.practiceMinutes} minutes</p>}
    <p>Attempt {p.attempt} of {p.maxAttempts}{p.reviewRequired && " · Human review required"}</p>
    <ActivityActions detail={d} realm={realm} own={own} command={command} item={p}/>
    {p.submissions.map(s => {
      const canReview = d.permissions.review && p.status === "SUBMITTED" && s.attempt === p.attempt;
      return <section className={styles.attempt} key={s.id}>
        <h4>Attempt {s.attempt} · {trainingLabel(s.result)}</h4>
        <p><time dateTime={s.submittedAt.toISOString()}>{s.submittedAt.toLocaleString("en-IN", { timeZone: p.timezone, dateStyle: "medium", timeStyle: "short" })}</time> · {p.timezone}
          {s.score !== null && ` · Score ${s.score.toFixed(1)}%`}</p>
        {s.feedback && <p><strong>Reviewer feedback</strong> · {s.feedback}</p>}
        {["REWORK_REQUIRED","REJECTED"].includes(p.status) && s.attempt === p.attempt && !s.feedback && <p>Ask your reviewer for rework instructions.</p>}
        {"evidence" in s && <Disclosure title="Submitted evidence" defaultOpen={canReview}>
          {typeof s.evidence?.text === "string" && <p className={styles.evidence}>{s.evidence.text}</p>}
          {Object.entries(s.evidence ?? {}).filter(([key, value]) => key !== "text" || typeof value !== "string").map(([key, value]) =>
            <div key={key}><strong>{trainingLabel(key)}</strong><pre>{JSON.stringify(value, null, 2)}</pre></div>)}
          {!Object.keys(s.evidence ?? {}).length && <p>No additional evidence was recorded.</p>}
          {"privateNotes" in s && s.privateNotes && <p>Private notes · {String(s.privateNotes)}</p>}
        </Disclosure>}
        {canReview && <OnboardingCommand realm={realm} own={false} command={command("REVIEW", { submissionId: s.id })}
          label="Save review" management review assessment={p.phase === "ASSESSMENT"} atDay30={p.phase === "ASSESSMENT" && d.durationDays === 30}/>}
      </section>;
    })}
    <Disclosure title="Completion signals"><dl className={styles.facts}>
      <div><dt>Acknowledgement</dt><dd>{trainingLabel(p.signals.acknowledgement)}</dd></div>
      <div><dt>Comprehension</dt><dd>{trainingLabel(p.signals.comprehension)}</dd></div>
      <div><dt>Playback</dt><dd>Not verified</dd></div>
    </dl></Disclosure>
  </article>;
}

export function EnrollmentDetail(props: Context & { navigation: ReactNode; back: string; backLabel: string; reviewerSearch?: string; reviewOnly: boolean }) {
  const { detail: d, realm, own, command, href } = props;
  const phaseAction = enrollmentPhaseAction(d, own, realm, command);
  const readinessAction = enrollmentReadinessAction(d, own, realm, command);
  const current = own && !phaseAction && ["ORIENTATION", "OJT", "NOT_READY"].includes(d.status) ? d.nextRequirement : null;
  const currentOnPage = current && d.progress.find(p => p.id === current.id);
  const featured = own ? (currentOnPage ? [currentOnPage] : []) : d.progress.filter(p => p.status === "SUBMITTED" && d.permissions.review);
  const featuredIds = new Set(featured.map(p => p.id));
  const remaining = d.progress.filter(p => !featuredIds.has(p.id));
  const readiness = <section className={styles.panel} id="enrollment-readiness">
    <h2>Readiness</h2><p>{d.readinessCriteria ?? "Readiness criteria have not been configured."}</p>
    <dl className={styles.facts}>{Object.entries(d.checks).map(([key, status]) =>
      <div key={key}><dt>{trainingLabel(key)}</dt><dd>{trainingLabel(status)}</dd></div>)}</dl>
    {readinessAction}
    {d.reviews.map(r => <p key={r.id}><strong>{trainingLabel(r.outcome)}</strong> · <time dateTime={r.reviewedAt.toISOString()}>{r.reviewedAt.toLocaleString("en-IN", { timeZone: d.today.timezone, dateStyle: "medium", timeStyle: "short" })}</time> · {d.today.timezone} {r.feedback}{r.cycle && <><br/>Day 30 · {r.cycle.direction.toLowerCase()} · {r.cycle.nextMonth}</>}</p>)}
  </section>;

  const renderItem = (item: Detail["progress"][number]) => <Requirement key={item.id} {...props} item={item}/>;
  return <section className={styles.page}>
    <header className={styles.heading}><Anchor className={styles.back} href={props.back}><ArrowLeft size={16}/>{props.backLabel}</Anchor>
      <div className={styles.titleRow}><h1>{d.title}</h1><TrainingStatus value={d.status}/></div>
      <p>{d.candidate} · {d.company} · {d.division} · Job version {d.version}</p>
      {d.status === "READY" && <p>Ready for activation. Activation is recorded separately.</p>}
      {d.control.paused && <p><TrainingStatus value="PAUSED"/></p>}
    </header>
    {props.navigation}
    <div className={styles.phaseSummary}>
      <TrainingProgress title="Orientation" progress={d.orientation} configured={d.orientation.configured}/>
      <TrainingProgress title="On-the-job training" progress={d.ojt} configured={d.ojt.configured}/>
    </div>
    {phaseAction && <section className={styles.panel}><h2>Next step</h2>{phaseAction}</section>}
    {readinessAction && readiness}
    {featured.length > 0 && <section className={styles.group}><h2>{own ? (featured[0].status === "SUBMITTED" ? "Awaiting trainer review" : featured[0].actionable ? "Continue training" : "Next requirement") : "Evidence awaiting your review"}</h2>
      {featured.map(renderItem)}</section>}
    {current && !currentOnPage && <Anchor href={href({reference:d.reference, progressAfter:undefined}) + "#training-" + encodeURIComponent(current.id)}>View next requirement · {current.title}<ArrowRight size={16}/></Anchor>}
    <section className={styles.group}><h2>{props.reviewOnly ? "Submitted requirements" : "Training requirements"}</h2>
      {remaining.map(renderItem)}
      {!remaining.length && <p className={styles.emptyLine}>{featured.length ? "All requirements on this page are shown above." : props.reviewOnly ? "No submitted evidence on this page." : "No training requirements on this page."}</p>}
      {d.nextCursor && <Anchor href={href({ reference: d.reference, progressAfter: d.nextCursor })}>More training requirements <ArrowRight size={16}/></Anchor>}
    </section>
    <Disclosure title="Daily training and reports"><TrainingToday detail={d} realm={realm} href={href} command={command} own={own}/></Disclosure>
    <Disclosure title="Skill milestones"><section><p>{d.learning.elapsedDay !== null ? d.learning.elapsedDay === 0 ? "The first working day has not opened yet." : `Training day ${d.learning.elapsedDay}${d.learning.durationDays ? ` / ${d.learning.durationDays} ${d.learning.dayMode === "WORKING" ? "working" : "calendar"} days` : ""}` : "OJT has not started."}</p>{!d.learning.configured && <p>OJT track not configured. Contact your trainer.</p>}<ol>{d.learning.milestones.map(m => <li key={m.key}><strong>{m.title}</strong><p>{m.completed} / {m.required} required activities / {m.status.replaceAll("_", " ")}</p></li>)}</ol></section></Disclosure>
    {!readinessAction && readiness}
    <section className={styles.panel}><h2>Training team</h2>
      <dl className={styles.facts}><div><dt>Trainer</dt><dd>{d.reviewerAssigned ? "Assigned" : "Not assigned"}</dd></div>
        <div><dt>Readiness reviewer</dt><dd>{d.readinessReviewerAssigned ? "Assigned" : "Not assigned"}</dd></div></dl>
      <EnrollmentTeamControls {...props}/>

    </section>
    <Disclosure title="Training controls and history"><TrainingManagement detail={d} realm={realm} own={own} href={href} command={command}/></Disclosure>
    <EnrollmentFollowUp {...props}/>
  </section>;
}
