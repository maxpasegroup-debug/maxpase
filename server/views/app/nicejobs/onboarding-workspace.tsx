import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { adminWorkspaceLabels } from "@client/lib/admin-work-areas";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { EnrollmentList, enrollmentQueues, trainingLabel } from "./enrollment-list";
import { ActivityActions, EnrollmentDetail, EnrollmentFollowUp, EnrollmentTeamControls, enrollmentPhaseAction, enrollmentReadinessAction } from "./enrollment-detail";
import styles from "@client/app/app/nicejobs/enrollments.module.css";
import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Progress, Button } from "@client/components/ui/primitives";
import { TextField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { ParticipantSectionIntro } from "./participant-section-intro";
import { participantLabels, participantPlanCopy } from "@client/lib/participant-language";
import { ParticipantNav } from "@client/app/app/nicejobs/participant-nav";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { onboardingService as service } from "@server/services/nicejobs/onboarding";
import { onboardingStates } from "@server/services/nicejobs/onboarding-input";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { workspaceReturnKeys } from "@client/lib/workspace-navigation";
import { OnboardingCommand } from "@client/app/app/nicejobs/onboarding-form";
import { ContentPreview } from "@client/app/app/nicejobs/content-preview";
import { TrainingToday } from "@client/app/app/nicejobs/training-today";
import { TrainingManagement } from "@client/app/app/nicejobs/training-management";

export async function OnboardingWorkspace({ userId, realm, base, query, language, navigation, adminViews }: { adminViews?: string[]; navigation?: Awaited<ReturnType<typeof service.navigation>>; language?: string; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (k: string) => typeof query[k] === "string" ? query[k] as string : undefined;
  const view = value("view") ?? "my-onboarding", own = ["my-onboarding", "my-day"].includes(view);
  const themed = realm === "jobs" && ["my-onboarding", "onboarding", "my-reviews"].includes(view);
  const listTitle = own ? "My enrollments" : view === "my-reviews" ? "Assigned training reviews"
    : adminViews ? adminWorkspaceLabels.onboarding : "Orientation and OJT";
  const filterKeys = ["companyId", "divisionId", "versionId", "reviewerUserId", "status", "readinessStatus", "search", "queue"];
  const keys = ["view", ...filterKeys, "reviewerSearch", ...workspaceReturnKeys];
  const href = (changes: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const k of keys) if (value(k)) p.set(k, value(k)!); for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k); return `${base}?${p}`; };
  try {
    const nav = navigation ?? await service.navigation(userId);
    if (own && !nav.own && !value("reference")) {
      const words = participantLabels(language);
      return <ParticipantSectionIntro kind="learn" title={words.learn} message={participantPlanCopy(language).learnGate}
        actions={[{ href: href({ view: "my-applications" }), label: words.records }, { href: href({ view: "opportunities" }), label: words.explore }]} />;
    }
    const today = own && view === "my-day" && !value("reference") ? await service.list(userId, true, { limit: 5,activeOnly:true }) : null;
    const selected = value("reference") ?? today?.records.find(r => !["READY", "CANCELLED"].includes(r.status))?.reference;
    const d = selected ? await service.detail(userId, selected, own, value("progressAfter"), { reviewOnly:!own && value("queue")==="REVIEW_REQUIRED",today:own && view==="my-day",...(value("reviewerSearch") ? { reviewerSearch: value("reviewerSearch") } : {}), ...(value("reviewersAfter") ? { reviewersAfter: value("reviewersAfter") } : {}), ...(value("readinessAfter") ? { readinessAfter: value("readinessAfter") } : {}) }) : null;
    const filters = Object.fromEntries(filterKeys.filter(k => value(k)).map(k => [k, value(k)]));
    const list = !d ? await service.list(userId, own, { ...filters, ...(value("cursor") ? { after: value("cursor") } : {}) }, view === "my-reviews") : null;
    const options = !d && !own ? await service.options(userId) : null;
    const command = (operation: string, extra = {}) => ({ applicationReference: d!.reference, revision: d!.revision, operation, idempotencyKey: randomUUID(), ...extra });
    const navigationLinks = own ? <ParticipantNav base={base} view={view} /> : adminViews ? null : <nav aria-label="Nice Jobs training">{[["my-onboarding", "My Onboarding", nav.own && query.control !== "boss"], ["onboarding", "Onboarding", nav.manage], ["my-reviews", "My Reviews", nav.reviews], ["training-management", "Training management", nav.manage]].filter(([, , allowed]) => allowed).map(([key, label]) => <Link key={String(key)} href={href({ view: String(key), cursor: undefined, status: undefined, readinessStatus: undefined })} aria-current={view === key ? "page" : undefined}>{label}</Link>)}<Link href={href({ view: own ? "my-applications" : "applications", status: undefined, readinessStatus: undefined, reviewerUserId: undefined })}>Applications</Link></nav>;
    const filtered = filterKeys.some(k => k !== "companyId" && value(k) && !(k === "queue" && value(k) === "ALL"));
    const reset = href({ ...Object.fromEntries(filterKeys.filter(k => k !== "companyId").map(k => [k, undefined])),
      reviewerSearch: undefined, section: own ? "records" : undefined });
    const managementDirectory = themed && view === "onboarding" && !!adminViews;
    const searchField = <TextField name="search" maxLength={120} defaultValue={value("search")}
      label={own ? "Job title or application ID" : "Participant, job title or application ID"}/>;
    const advancedFields = <><ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
      options={[{ value: "", label: "All" }, ...onboardingStates.map(s => ({ value: s, label: trainingLabel(s) }))]} /><ChoiceField name="readinessStatus" defaultValue={value("readinessStatus") ?? ""} label="Readiness"
      options={[{ value: "", label: "All" }, ...["PENDING", "READY", "NOT_READY", "NEEDS_REVIEW"].map(s => ({ value: s, label: trainingLabel(s) }))]} />{options && <><ChoiceField name="companyId" defaultValue={value("companyId") ?? options.company.id} label="Company"
      options={[{ value: options.company.id, label: options.company.name }]} /><ChoiceField name="divisionId" defaultValue={value("divisionId") ?? ""} label="Division"
      options={[{ value: "", label: "All authorized divisions" }, ...options.divisions.map(o => ({ value: o.id, label: o.name }))]} /><ChoiceField name="versionId" defaultValue={value("versionId") ?? ""} label="Job version"
      options={[{ value: "", label: "All authorized job versions" }, ...options.versions.map(o => ({ value: o.id, label: `${o.title} / v${o.number}` }))]} /><ChoiceField name="reviewerUserId" defaultValue={value("reviewerUserId") ?? ""} label="Reviewer"
      options={[{ value: "", label: "All assigned reviewers" }, ...options.reviewers.map(o => ({ value: o.id, label: o.name }))]} />{options.limited && <p>Filter choices are limited to 100 records. Narrow the list using search.</p>}</>}</>;
    const apply = <div className={themed ? styles.actions : undefined}>
      <Button type="submit" color="primary" className="button">Apply filters</Button>
      {themed && filtered ? <Anchor href={reset}>Clear filters</Anchor> : filters.search && <Link href={href({ view, search: undefined, ...(view === "my-onboarding" ? { section: "records" } : {}) })}>Clear search</Link>}
    </div>;
    const listFilters = <Form key={JSON.stringify(filters)} method="get" action={base} className={managementDirectory ? styles.directoryFilters : themed ? styles.filters : "nj-filters"} role="search" aria-label="Filter enrollments"><WorkspaceReturnFields query={query} />{own && ["companyId", "divisionId", "versionId", "reviewerUserId", "queue"].map(key => value(key) && <HiddenField key={key} name={key} value={value(key)}/>)}<HiddenField name="view" value={view} />{view === "my-onboarding" && <HiddenField name="section" value="records" />}
      {managementDirectory ? <>
        {value("queue") && <HiddenField name="queue" value={value("queue")}/>}
        <div className={styles.directorySearch}>{searchField}{apply}</div>
        <details className={styles.advanced} open={["status","readinessStatus","divisionId","versionId","reviewerUserId"].some(k => !!value(k)) || undefined}>
          <summary>More filters</summary><div>{advancedFields}</div>
        </details>
      </> : <>
        {!own && <ChoiceField name="queue" defaultValue={value("queue") ?? "ALL"} label="Attention queue" options={enrollmentQueues}/>}
        {searchField}{advancedFields}{apply}
      </>}
    </Form>;
    if (themed) {
      const sectionNav = own ? <Anchor className={styles.hub} href={base + "?view=my-onboarding"}>My Training</Anchor> : navigationLinks;
      const listContext = (changes: Record<string, string | undefined>) => href({
        cursor: value("cursor"), section: own ? "records" : undefined, ...changes,
        ...(changes.view && changes.view !== view ? { cursor: undefined, section: undefined } : {}),
      });
      if (d) return <EnrollmentDetail detail={d} own={own} realm={realm} base={base} href={listContext}
        back={listContext({ reference: undefined, reviewerSearch: undefined })} backLabel={listTitle}
        reviewerSearch={value("reviewerSearch")} reviewOnly={!own && value("queue") === "REVIEW_REQUIRED"}
        navigation={own ? null : sectionNav} command={command}/>;
      if (list) return <EnrollmentList title={listTitle} rows={list.records} own={own} assigned={view === "my-reviews"} href={listContext}
        directory={managementDirectory ? {queue: value("queue") ?? "ALL",
          applicationsHref: adminViews?.includes("applications") ? niceJobsControlHref(base, "applications", query) : undefined} : undefined}
        filters={own || managementDirectory ? listFilters : <section><AdminDirectoryFilters title="Enrollment filters" active={filtered}>{listFilters}</AdminDirectoryFilters></section>}
        filtered={filtered} reset={reset} next={list.nextCursor} cursor={value("cursor")} navigation={sectionNav}/>;
    }
    return <section className="nj-workspace"><header><p>AIRA Career Hub / Nice Jobs</p><h1>{d ? d.title : own ? view === "my-day" ? participantLabels(language).today : participantLabels(language).learn : view === "my-reviews" ? "My Reviews" : view==="training-management"?"Training management":"Onboarding"}</h1></header>
      {navigationLinks}
      {today && today.records.length>1 && <nav aria-label="Choose training">{today.records.map(r=><Link key={r.reference} href={href({reference:r.reference,progressAfter:undefined})}>{r.title} / v{r.version}</Link>)}</nav>}{today?.nextCursor && <Link href={href({view:"my-onboarding",reference:undefined,section:"records"})}>More training enrollments</Link>}
      {d ? <><Link href={href({ view: own ? "my-onboarding" : view, reference: undefined })}>Back to {own ? "My Onboarding" : view === "my-reviews" ? "My Reviews" : view==="training-management"?"Training management":"Onboarding"}</Link><p>{d.candidate} / {d.company} / {d.division} / Job version {d.version}</p><strong>{d.status.replaceAll("_", " ")}</strong>{d.status === "READY" && <p>Ready for activation. Not activated.</p>}
        <div className="nj-training-summary">{[["Orientation", d.orientation], ["OJT", d.ojt]].map(([title, progress]) => { const p = progress as typeof d.orientation; return <div key={String(title)}><h2>{String(title)}</h2>{p.configured ? <><p>{p.completed} of {p.required} mandatory requirements completed</p><Progress aria-label={`${title} completion`} maxValue={p.required} value={p.completed} /></> : <p>NOT CONFIGURED</p>}</div>; })}</div>
        <TrainingToday detail={d} realm={realm} href={href} command={command} own={own}/>
        <TrainingManagement detail={d} realm={realm} own={own} href={href} command={command}/>
        <section><h2>Skill milestones</h2><p>{d.learning.elapsedDay !== null ? d.learning.elapsedDay === 0 ? "The first working day has not opened yet." : `Training day ${d.learning.elapsedDay}${d.learning.durationDays ? ` / ${d.learning.durationDays} ${d.learning.dayMode === "WORKING" ? "working" : "calendar"} days` : ""}` : "OJT has not started."}</p>{!d.learning.configured && <p>OJT track not configured. Contact your trainer.</p>}<ol>{d.learning.milestones.map(m => <li key={m.key}><strong>{m.title}</strong><p>{m.completed} / {m.required} required activities / {m.status.replaceAll("_", " ")}</p></li>)}</ol></section>
        {enrollmentPhaseAction(d, own, realm, command)}
        {!d.reviewerAssigned && <p>Trainer or mentor not assigned.</p>}{!d.readinessReviewerAssigned && <p>Readiness reviewer not assigned.</p>}
        {own && d.nextRequirement && <p><strong>Next: </strong><Anchor href={d.progress.some(p => p.id === d.nextRequirement!.id) ? `#training-${d.nextRequirement.id}` : href({ reference: d.reference })}>{d.nextRequirement.title}</Anchor>{d.nextRequirement.status === "SUBMITTED" && " / Awaiting trainer review"}</p>}
        <EnrollmentTeamControls detail={d} realm={realm} base={base} command={command} href={href} reviewerSearch={value("reviewerSearch")}/>
        <h2>Training requirements</h2><div className="nj-application-list">{d.progress.map(p => <article key={p.id} id={`training-${p.id}`}><p>{p.phase.replaceAll("_", " ")} / {p.contentType}</p><h3>{p.dayNumber?`Day ${p.dayNumber}: `:""}{p.title}{p.milestone?" / Milestone assessment":""}</h3>{p.learningText && <p>{p.learningText}</p>}{p.evidenceRequirements && <p>Evidence requirements: {p.evidenceRequirements}</p>}{p.opensAt && p.opensAt>new Date() && <p>Opens {p.scheduledDate} / {p.timezone}</p>}<strong>{p.status === "SUBMITTED"?"Awaiting review":p.status.replaceAll("_", " ")}</strong>{p.overdue && <p>Overdue / Not completed</p>}{p.lockReason && <p>{p.lockReason}</p>}<p>Acknowledgement: {p.signals.acknowledgement.replaceAll("_"," ")} / Comprehension: {p.signals.comprehension.replaceAll("_"," ")} / Playback: not verified</p><p>{p.text}</p>{p.expectedOutcome && <p>Expected outcome: {p.expectedOutcome}</p>}{p.link && <ResourceMedia src={p.link} title={p.title} type={p.contentType}/>}{p.link && <Anchor href={p.link} target="_blank" rel="noreferrer noopener">Open lesson</Anchor>}{p.resource && <ContentPreview realm={realm} base={base} versionId={p.resource.id} management={!own} applicationReference={own ? d.reference : undefined} filename={p.resource.file.filename} mime={p.resource.file.mime} captions={p.resource.captions} transcript={p.resource.transcript} />}{p.privateContent && !p.resource && <p>Private content delivery is not configured. Contact your trainer.</p>}{p.practiceMinutes && <p>Practice: {p.practiceMinutes} minutes</p>}{p.dueAt && <p>Due {new Intl.DateTimeFormat("en-IN",{timeZone:p.timezone,dateStyle:"medium",timeStyle:"short"}).format(p.dueAt)} / {p.timezone}</p>}<p>Attempts: {p.attempt} of {p.maxAttempts}{p.reviewRequired && " / Human review required"}</p>
          <ActivityActions detail={d} realm={realm} own={own} item={p} command={command}/>
          {p.submissions.map(s => <div key={s.id}><p>Attempt {s.attempt}: {s.result.replaceAll("_", " ")}{s.score !== null && ` / Score ${s.score.toFixed(1)}%`}</p>{s.feedback && <p>Reviewer feedback / Rework instructions: {s.feedback}</p>}{["REWORK_REQUIRED","REJECTED"].includes(p.status) && s.attempt===p.attempt && !s.feedback && <p>Ask your reviewer for rework instructions.</p>}{"evidence" in s && <Disclosure title="Submitted evidence"><pre>{JSON.stringify(s.evidence, null, 2)}</pre>{"privateNotes" in s && s.privateNotes && <p>Private notes: {String(s.privateNotes)}</p>}</Disclosure>}{d.permissions.review && p.status === "SUBMITTED" && s.attempt === p.attempt && <OnboardingCommand realm={realm} own={false} command={command("REVIEW", { submissionId: s.id })} label="Save review" management review assessment={p.phase === "ASSESSMENT"} atDay30={p.phase === "ASSESSMENT" && d.durationDays === 30} />}</div>)}</article>)}</div>
        {d.nextCursor && <Link href={href({ reference: d.reference, progressAfter: d.nextCursor })}>More training requirements</Link>}
        <h2>Readiness</h2><p>{d.readinessCriteria ?? "NOT CONFIGURED"}</p><dl className="nj-detail">{Object.entries(d.checks).map(([key, status]) => <div key={key}><dt>{key}</dt><dd>{status.replaceAll("_", " ")}</dd></div>)}</dl>
        {enrollmentReadinessAction(d, own, realm, command)}
        {d.reviews.map(r => <p key={r.id}>{r.outcome.replaceAll("_", " ")} / {r.reviewedAt.toISOString()} {r.feedback}{r.cycle && <><br/>Day 30 · {r.cycle.direction.toLowerCase()} · {r.cycle.nextMonth}</>}</p>)}
        <EnrollmentFollowUp detail={d} realm={realm} command={command}/>
      </> : <>{listFilters}<div className="nj-application-list">{!list?.records.length && <p>No onboarding records match these filters in your authorized scope.{own && " Accept an offer and enroll from My Applications."}</p>}{list?.records.map(r => <article key={r.id}><h2><Link href={href({ reference: r.reference })}>{r.title}</Link></h2><p>{r.candidate} / {r.division} / v{r.version}</p><strong>{r.status.replaceAll("_", " ")}</strong><p>Readiness: {r.readinessStatus.replaceAll("_", " ")}</p><p>Orientation: {r.configuration.orientation ? `${r.orientation.completed} / ${r.orientation.required} mandatory requirements` : "NOT CONFIGURED"}</p><p>OJT: {r.configuration.ojt ? `${r.ojt.completed} / ${r.ojt.required} mandatory requirements` : "NOT CONFIGURED"}</p><p>Trainer: {r.reviewer}</p><p>Awaiting review: {r.reviewQueue} / Pending milestones: {r.pendingMilestones} / Overdue: {r.overdue}</p>{r.oldestReviewAt && <p>Oldest pending evidence: {r.oldestReviewAt.toISOString()} UTC</p>}{r.paused && <p>Training paused / Calendar unchanged</p>}<p>Readiness reviewer: {r.readinessReviewer}</p><p>Attention: {r.attention.replaceAll("_", " ")}</p>{Object.entries(r.configuration).filter(([, configured]) => !configured).map(([key]) => <p key={key}>{key}: NOT CONFIGURED</p>)}</article>)}</div>{list?.nextCursor && <Link href={href({ cursor: list.nextCursor })}>Next page</Link>}</>}
    </section>;
  } catch (e) {
    if (themed && (e instanceof AccessError || e instanceof NiceJobsUnavailable || e instanceof ZodError)) {
      const denied = e instanceof AccessError;
      return <section className={styles.page}><header className={styles.heading}><h1>{listTitle}</h1></header>
        <Feedback tone="danger">{denied ? "This enrollment view is unavailable to your account." : e instanceof ZodError ? "These enrollment filters are invalid." : "Training records are temporarily unavailable."}</Feedback>
        <Anchor href={denied ? base : e instanceof NiceJobsUnavailable ? base + "?" + new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string")).toString() : href({view, section: own ? "records" : undefined, ...Object.fromEntries(filterKeys.filter(k => k !== "companyId").map(k => [k, undefined]))})}>{denied ? "Return to workspace" : e instanceof ZodError ? "Reset filters" : "Try again"}</Anchor></section>;
    }
    if (e instanceof AccessError || e instanceof NiceJobsUnavailable || e instanceof ZodError) return <section className="nj-workspace"><h1>Onboarding</h1><Feedback tone="danger">{e instanceof ZodError ? "Invalid onboarding filters." : e instanceof NiceJobsUnavailable ? "Nice Jobs is currently unavailable." : "This onboarding view is not available to your account."}</Feedback><Link href={`${base}?view=${view}`}>Back to onboarding</Link></section>;
    throw e;
  }
}
