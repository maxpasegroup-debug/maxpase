import { earningPlanSetupHref } from "@server/services/nicejobs/journey-profile";
import { hasAvailableRole } from "@client/lib/job-level-requirement";
import { redirect } from "next/navigation";
import { AvailableJobs } from "./available-jobs";
import { participantWorkspaceHref } from "@client/lib/job-application-navigation";
import { PostingRolePicker } from "./posting-role-picker";
import { AdminApplications } from "./admin-applications";
import { AdminApplicationDetail } from "./admin-application-detail";
import { ApplicantDetail, ApplicantError, ApplicantJoining, ApplicantList, type ApplicationTask } from "./applicant-applications";
import styles from "@client/app/app/nicejobs/applicant-applications.module.css";
import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { Feedback } from "@client/components/ui/feedback";
import { Disclosure } from "@client/components/ui/disclosure";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { Anchor, Link } from "@client/components/ui/navigation";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { applicationService as service } from "@server/services/nicejobs/applications";
import { applicationStates } from "@server/services/nicejobs/application-configuration";
import { ApplicationCommand, CandidateApplicationForm } from "@client/app/app/nicejobs/application-form";
import { workspaceReturnKeys } from "@client/lib/workspace-navigation";
import { ZodError } from "zod";
import { RecruitmentWorkspace } from "./recruitment-workspace";
import { randomUUID } from "node:crypto";
import { OnboardingCommand } from "@client/app/app/nicejobs/onboarding-form";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { preOfferService } from "@server/services/nicejobs/pre-offer";
import { PreOfferForm } from "@client/app/app/nicejobs/pre-offer-form";
import { recruitmentService } from "@server/services/nicejobs/recruitment";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import { PostingMaterials } from "./posting-materials";
import { CandidateJourney } from "@client/app/app/nicejobs/candidate-journey";

const applicantGuidance: Record<string, string> = {
  SUBMITTED: "Your application is with the hiring team. Wait for their review.",
  ELIGIBILITY_REVIEW: "The hiring team is checking your eligibility. Wait for their decision.",
  SCREENING: "The hiring team is reviewing your answers. Wait for their decision.",
  SHORTLISTED: "Wait for the hiring team to confirm the next stage.",
  MANAGEMENT_REVIEW: "Wait for management to review your application.",
  APPROVED: "Wait for your offer. You can review it here once it is issued.",
  ORIENTATION_INVITED: "Wait for the hiring team to make the next application step available.",
  OFFER_ACCEPTED: "Contact the hiring team for your onboarding details.",
  OFFER_DECLINED: "You declined this offer. No further action is required.",
  REJECTED: "The hiring team has finished its review. No further action is required.",
  WITHDRAWN: "You withdrew this application. No further action is required.",
  CLOSED: "This application is closed. No further action is required.",
};

export async function ApplicationWorkspace({ userId, realm, base, query }: { userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = value("view") ?? "my-applications", own = view !== "applications";
  const applicant = own && realm === "jobs";
  const adminApplications = view === "applications" && realm === "jobs" && query.control === "boss";
  const href = (changes: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const key of ["view", "status", "companyId", "divisionId", "versionId", "search", "interviewFrom", "interviewTo", ...workspaceReturnKeys]) if (value(key)) p.set(key, value(key)!);
    for (const [key, v] of Object.entries(changes)) if (v) p.set(key, v); else p.delete(key);
    return participantWorkspaceHref(base, p);
  };
  try {
    const versionId = value("versionId");
    if (applicant && view === "apply" && versionId && !value("reference")) {
      const application = await service.applicationForPosting(userId, versionId, value("postingRoleId"));
      if (application) redirect(href({ view: "my-applications", reference: application.reference, versionId: undefined,
        search: undefined, status: undefined, divisionId: undefined, interviewFrom: undefined, interviewTo: undefined }));
    }
    const navigation = await service.navigation(userId);
    const training = await onboardingService.navigation(userId);
    const filters = { ...(value("companyId") ? { companyId: value("companyId") } : {}), ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), ...(value("versionId") ? { versionId: value("versionId") } : {}), ...(value("status") ? { status: value("status") } : {}), ...(value("interviewFrom") ? { interviewFrom: value("interviewFrom") } : {}), ...(value("interviewTo") ? { interviewTo: value("interviewTo") } : {}), search: value("search") ?? "", ...(value("cursor") ? { after: value("cursor") } : {}) };
    const detail = value("reference") ? await service.detail(userId, value("reference")!, own, value("historyBefore") ? Number(value("historyBefore")) : undefined, adminApplications) : null;
    const materials = detail?.status === "OFFER_ACCEPTED" && own ? (await service.jobResources(userId, detail.reference)).map(group =>
      <PostingMaterials key={group.reference} {...group} base={base} access={{ jobApplication: group.reference }}/>) : [];
    const preOffer = detail ? await preOfferService.detail(userId, detail.reference, own) : null;
    const recruitment=detail?await recruitmentService.detail(userId,detail.reference,own,{...(value("interviewsAfter")?{interviewsAfter:value("interviewsAfter")}:{}),...(value("offersAfter")?{offersAfter:value("offersAfter")}:{}),...(value("interviewerSearch")?{interviewerSearch:value("interviewerSearch")}:{}),...(value("interviewersAfter")?{interviewersAfter:value("interviewersAfter")}: {})}) : null;
    const enrolled=detail && own && training.own?await onboardingService.enrollment(userId,detail.reference):null;
    const offer=recruitment?.currentOffer;
    const guided = detail?.guided ?? false;
    const archived = detail?.jobArchived && ["DRAFT", "ORIENTATION_INVITED", "SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING", "SHORTLISTED", "INTERVIEW", "MANAGEMENT_REVIEW", "APPROVED", "OFFER"].includes(detail.status);
    const invited = detail?.status === "ORIENTATION_INVITED";
    const opportunities = (view === "opportunities" || view === "apply") && !detail ? await service.opportunities(userId, filters) : null;
    const applications = !opportunities && !detail ? await service.list(userId, own, filters, adminApplications) : null;
    const options = !own && !detail ? await service.options(userId, false, value("versionId")) : null;
    const NavLink = applicant ? Anchor : Link;
    const links = <nav className={applicant ? styles.navigation : undefined} aria-label="Nice Jobs applications">
      {[
        ["opportunities", applicant ? "Explore opportunities" : "Available jobs", navigation.own && query.control !== "boss"],
        ["my-applications", "My Applications", navigation.own && query.control !== "boss" && !(applicant && (detail || view === "my-applications"))],
        ["applications", "Applications", navigation.manage && query.control === "boss"],
        ["templates", "Job postings", navigation.templates && query.control === "boss"],
      ].filter(([, , allowed]) => allowed).map(([key, name]) => <NavLink key={String(key)}
        href={href({ view: String(key), versionId: undefined, status: undefined, divisionId: undefined, search: undefined })}
        aria-current={view === key && (!applicant || !detail) ? "page" : undefined}>{name}</NavLink>)}
      {[
        ["my-onboarding", "My Onboarding", training.own && query.control !== "boss"],
        ["onboarding", "Onboarding", training.manage && query.control === "boss"],
        ["my-reviews", "My Reviews", training.reviews && query.control === "boss"],
      ].filter(([, , allowed]) => allowed).map(([key, name]) => <NavLink key={String(key)}
        href={href({ view: String(key), status: undefined })}>{name}</NavLink>)}
    </nav>;
    if (applicant && opportunities) return <AvailableJobs base={base} realm={realm} query={query} href={href} jobs={opportunities} navigation={links}/>;
    if (applicant && applications) return <ApplicantList base={base} query={query} href={href} applications={applications} navigation={links}/>;
    if (adminApplications && applications && options) {
      return <AdminApplications base={base} query={query} href={href} applications={applications} options={options}/>;
    }
    function record() {
      if (!detail) return null;
      const ProfileDisclosure = applicant || adminApplications ? NativeDisclosure : Disclosure;
      const profile = detail.applicant && <ProfileDisclosure title="Applicant profile"><dl className="nj-detail">{Object.entries(detail.applicant).filter(([key]) => key !== "consent").map(([key, value]) => <div key={key}><dt>{key === "minutes" ? "Daily availability" : key[0].toUpperCase() + key.slice(1)}</dt><dd>{key === "minutes" ? dailyAvailabilityLabel(value) : value || "None provided"}</dd></div>)}</dl></ProfileDisclosure>;
      const earningGoal = own && realm === "jobs" && detail.status === "OFFER_ACCEPTED" && <Link className="button button-primary" href={earningPlanSetupHref(base)}>Set my monthly earning goal</Link>;
      const invitation = own && invited && <Feedback>Orientation invitation recorded. This is not an employment decision or an issued offer.</Feedback>;
      const trainingSection = detail.status === "OFFER_ACCEPTED" && own && training.own && <section><h2>Orientation &amp; OJT</h2><p>Your approved training enrollment is created automatically from the accepted offer.</p>{!enrolled && <OnboardingCommand realm={realm} own command={{ applicationReference: detail.reference, revision: detail.revision, operation: "ENROLL", idempotencyKey: randomUUID() }} label="Restore training enrollment" />}{enrolled && <p>Enrollment recorded / {enrolled.status.replaceAll("_"," ")} / Job version {enrolled.version}</p>}<Link href={href({ view: "my-onboarding", reference: detail.reference })}>Open My Onboarding</Link></section>;
      const journey = own && recruitment && <CandidateJourney applicationId={detail.applicationId} submittedAt={detail.submittedAt} status={detail.status} eligibility={detail.eligibilityStatus} screening={detail.screeningStatus} orientation={preOffer?.passed??null} policies={preOffer?.accepted??null} interviewRequired={recruitment.interviewRequired} interviewCompleted={recruitment.completedInterview && detail.status!=="INTERVIEW"} offerIssued={!!offer} offerAccepted={!!offer?.acceptedAt} offerExpired={!!offer?.expired} enrollment={enrolled?.status??null} programme={offer?.snapshot.programme?{...offer.snapshot.programme,jobVersion:offer.snapshot.jobVersion}:null} guided={guided} archived={archived} assigned={detail.jobAssigned} automaticMatch={!!offer?.snapshot.automaticMatch}/>;
      const orientation = own && preOffer && (!guided || detail.status !== "DRAFT") && <PreOfferForm key={preOffer.revision} realm={realm} reference={detail.reference} detail={preOffer} />;
      const appeal = detail.status !== "DRAFT" && <Disclosure title="Human review and appeals" defaultOpen={adminApplications && detail.appeals[0]?.action === "APPEAL"}>
        {detail.appeals.map(entry => <p key={entry.revision}><strong>{entry.action === "APPEAL" ? "Participant request" : "Reviewer response"}</strong> · {entry.createdAt.toISOString().slice(0, 10)}<br/>{entry.internalReason}</p>)}
        {own && detail.appeals[0]?.action !== "APPEAL" && <ApplicationCommand realm={realm} operation="APPEAL" reference={detail.reference} revision={detail.revision} label="Request human review"><TextAreaField name="reason" label="Which decision should be reviewed, and why?" maxLength={1000} isRequired /></ApplicationCommand>}
        {detail.appeals[0]?.action === "APPEAL" && <Feedback>Awaiting human review.</Feedback>}
        {detail.canAnswerAppeal && detail.appeals[0]?.action === "APPEAL" && <ApplicationCommand realm={realm} operation="ANSWER_APPEAL" reference={detail.reference} revision={detail.revision} label="Send reviewer response"><TextAreaField name="reason" label="Decision, reasons and next steps for the participant" maxLength={1000} isRequired /></ApplicationCommand>}
      </Disclosure>;
      const recruitmentSection = <RecruitmentWorkspace showHeading={!adminApplications} initial={recruitment??undefined} userId={userId} reference={detail.reference} own={own} realm={realm} href={href} interviewsAfter={value("interviewsAfter")} offersAfter={value("offersAfter")} interviewerSearch={value("interviewerSearch")} interviewersAfter={value("interviewersAfter")} />;
      const profileLink = own && detail.canEdit && !detail.applicant && <Link className="button" href={((realm === "corporate" || base.startsWith("/sites/")) ? "/sites/jobs" : "") + "/signup/about-you?application=" + encodeURIComponent(detail.reference)}>Complete your application profile</Link>;
      const questionForm = own && detail.canEdit && detail.applicant && (!invited || preOffer?.passed && preOffer.accepted) && <CandidateApplicationForm key={detail.revision} realm={realm} reference={detail.reference} revision={detail.revision} form={detail.form} initial={detail.answers} stage={guided ? invited ? "detailed" : "short" : "all"} />;
      const closedDraft = own && detail.status === "DRAFT" && !detail.canEdit && <p>{detail.roleFull ? "All vacancy slots for this job are filled." : detail.levelLock ? detail.levelLock + "." : "This job version is no longer receiving applications."} Your draft is preserved.</p>;
      const withdrawal = own && detail.canWithdraw && <ApplicationCommand realm={realm} operation="WITHDRAW" reference={detail.reference} revision={detail.revision} label="Withdraw application" confirm />;
      const nextStep = enrolled
        ? enrolled.status === "CANCELLED" ? "Contact your manager about cancelled training" : "Open your recorded training enrollment"
        : invited && preOffer?.passed && preOffer.accepted ? "Submit your detailed application for human review" : detail.nextStep;
      if (applicant) {
        let task: ApplicationTask | undefined;
        let guidance = applicantGuidance[detail.status] ?? detail.nextStep;
        const reviewPending = detail.appeals[0]?.action === "APPEAL";
        const waitingForReview = "Your review request is with the hiring team. Wait for their response.";
        if (archived) {
          guidance = "The hiring team archived this posting. Your application history is available below.";
        } else if (detail.jobAssigned) {
          guidance = "Your assignment is active. Open your job space to see your work and resources.";
        } else if (profileLink || questionForm) {
          task = "questions";
          guidance = profileLink ? "Complete your profile to continue your application."
            : invited ? "Submit your detailed answers for review." : "Answer the application questions and submit when you’re ready.";
        } else if (orientation && preOffer?.actionable && !preOffer.accepted) {
          task = "orientation";
          guidance = preOffer.passed ? "Read and acknowledge the role policies." : "Watch the role video, then answer the orientation questions.";
          if (!preOffer.passed && preOffer.attempts >= preOffer.maxAttempts) {
            guidance = reviewPending ? waitingForReview : "You’ve used your orientation attempts. You can request a review under Manage application.";
          }
        } else if ((detail.status === "DRAFT" || invited) && !detail.canEdit) {
          guidance = detail.levelLock || (detail.roleFull ? "All openings for this job are filled." : "This job is closed to submissions.");
        } else if (detail.status === "OFFER") {
          if (offer && !offer.expired && ["ISSUED", "VIEWED"].includes(offer.status)) {
            task = "recruitment";
            guidance = recruitment?.autoJoinMatches ? "Automatic joining is on. Your job starts once the final requirements are met."
              : recruitment?.autoJoinEnabled ? "The issued terms have changed. Review the new offer to join this job."
              : "Review the offer terms. Accepting activates your job assignment.";
          } else {
            guidance = offer?.expired ? "This offer has expired. Contact the hiring team about your options." : "Wait for an updated offer from the hiring team.";
          }
        } else if (detail.status === "INTERVIEW") {
          task = "recruitment";
          guidance = "Check your interview details below for the schedule and instructions.";
        } else if (trainingSection) {
          if (enrolled?.status === "CANCELLED") guidance = "Contact your manager about your cancelled training.";
          else {
            task = "training";
            guidance = enrolled ? "Open My Onboarding to see your training progress and next activity." : "Restore your training enrollment to open My Onboarding.";
          }
        }
        if (!task && !archived && !detail.jobAssigned && reviewPending) guidance = waitingForReview;
        const joining = recruitment && !archived && !["OFFER_ACCEPTED", "OFFER_DECLINED", "CLOSED", "WITHDRAWN", "REJECTED"].includes(detail.status) &&
          <ApplicantJoining recruitment={recruitment} realm={realm} detail={detail} watch={!task || task === "recruitment"}/>;
        const destination = archived ? { label: "Browse open jobs", href: href({ view: "apply", status: undefined, search: undefined, versionId: undefined, divisionId: undefined }) }
          : detail.jobAssigned ? { label: "Open job space", href: href({ view: "job-space", reference: detail.reference }) } : undefined;
        return <ApplicantDetail action={destination} archived={!!archived} joining={joining} materials={materials} detail={detail} back={href({ view: "my-applications", reference: undefined, cursor: value("cursor") })}
          nextStep={guidance} task={task} questions={profileLink || questionForm || closedDraft} journey={journey} orientation={orientation}
          training={trainingSection} earningGoal={earningGoal} profile={profile}
          recruitment={recruitment?.interviews?.length || recruitment?.offers?.length || task === "recruitment" ? recruitmentSection : null} appeal={appeal} withdrawal={withdrawal} navigation={links}/>;
      }
      const managementActions = detail.management ? [
            ["ELIGIBILITY", "Evaluate eligibility", "evaluate", ["SUBMITTED", "ELIGIBILITY_REVIEW"].includes(detail.status)],
            ["SCREENING", "Evaluate screening", "evaluate", detail.status === "SCREENING" && ["PENDING", "NOT_CONFIGURED"].includes(detail.screeningStatus)],
            ["ELIGIBILITY_REVIEW", "Resolve eligibility review", "evaluate", detail.status === "ELIGIBILITY_REVIEW" && detail.eligibilityStatus === "NEEDS_REVIEW"],
            ["SCREENING_REVIEW", "Resolve screening review", "evaluate", detail.status === "SCREENING" && detail.screeningStatus === "NEEDS_REVIEW"],
            ["SHORTLIST", "Shortlist", "shortlist", detail.status === "SCREENING" && detail.eligibilityStatus === "ELIGIBLE" && detail.screeningStatus === "PASSED"],
            ["REJECT", "Reject", "reject", ["SUBMITTED", "ELIGIBILITY_REVIEW", "SCREENING"].includes(detail.status)],
            ["CLOSE", "Close record", "close", ["REJECTED", "WITHDRAWN"].includes(detail.status)],
          ].filter(([, , key, available]) => available && detail.management!.permissions[String(key)]).map(([operation, label]) => <Disclosure key={String(operation)} title={label}><ApplicationCommand realm={realm} operation={String(operation)} reference={detail.reference} revision={detail.revision} label={String(label)} confirm><TextAreaField name="reason" isRequired maxLength={1000} label="Management-only reason" />{["ELIGIBILITY_REVIEW", "SCREENING_REVIEW"].includes(String(operation)) && <ChoiceField name="reviewResult" required label="Verified result"
      options={[{ value: "", label: "Select" }, ...(operation === "ELIGIBILITY_REVIEW" ? ["ELIGIBLE", "INELIGIBLE"] : ["PASSED", "FAILED"]).map(result => ({ label: result }))]} />}{operation === "REJECT" && <>{!!detail.form.rejectionCategories.length && <ChoiceField name="category" required label="Reason category"
      options={[{ value: "", label: "Select" }, ...detail.form.rejectionCategories.map(c => ({ label: c }))]} />}<TextAreaField name="candidateMessage" maxLength={1000} label="Candidate-visible message" /></>}</ApplicationCommand></Disclosure>) : [];
      if (adminApplications) return <AdminApplicationDetail detail={detail} preOffer={preOffer}
        back={href({ reference: undefined, cursor: value("cursor") })} profile={profile} appeals={appeal}
        recruitment={recruitmentSection} managementActions={managementActions}
        showRecruitment={!!(recruitment?.offers?.length || recruitment?.interviews?.length || ["SHORTLISTED", "INTERVIEW", "MANAGEMENT_REVIEW", "APPROVED", "OFFER"].includes(detail.status) || value("interviewerSearch") || value("offersAfter") || value("interviewsAfter"))}
        olderHistory={detail.management?.nextRevision != null ? href({ reference: detail.reference, cursor: value("cursor"), historyBefore: String(detail.management.nextRevision) }) : undefined}/>;
      return <><Link href={href({ reference: undefined, cursor: undefined })}>Back to applications</Link><h2>{detail.title}</h2><dl className="nj-detail"><dt>Candidate</dt><dd>{detail.candidateName}</dd><dt>Company</dt><dd>{detail.company}</dd><dt>Division</dt><dd>{detail.division}</dd><dt>Submitted</dt><dd>{detail.submittedAt?.toISOString().slice(0, 10) ?? "Not submitted"} {detail.submittedAt && "UTC"}</dd><dt>Status</dt><dd>{detail.status.replaceAll("_", " ")}</dd><dt>Eligibility</dt><dd>{detail.eligibilityStatus.replaceAll("_", " ")}</dd><dt>Screening</dt><dd>{detail.screeningStatus.replaceAll("_", " ")}</dd><dt>Next step</dt><dd>{nextStep}</dd>{detail.candidateMessage && <><dt>Message</dt><dd>{detail.candidateMessage}</dd></>}</dl>
        {profile}
        {earningGoal}
        {materials}
        {invitation}
        {trainingSection}
        {journey}
        {orientation && <div id="application-orientation" tabIndex={-1}>{orientation}</div>}
        {!own && preOffer && <p>Pre-offer orientation: {preOffer.passed ? "Passed" : "Pending"}. Policies: {preOffer.accepted ? "Acknowledged" : "Pending"}.</p>}
        {appeal}
        {recruitmentSection && <div id="application-recruitment" tabIndex={-1}>{recruitmentSection}</div>}
        <section><h2>Opportunity terms</h2><OpportunityDisclosure disclosure={detail.disclosure} /></section>
        {profileLink}
        {questionForm}
        {closedDraft}
        {withdrawal}
        {detail.management && <><h2>Management review</h2><p>{detail.management.candidate} / Job version {detail.management.version}</p><h3>Application answers</h3><dl className="nj-detail">{detail.form.fields.map(f => <div key={f.key}><dt>{f.label}</dt><dd>{String(detail.answers[f.key] ?? "Not provided")}</dd></div>)}</dl>
          <div className="nj-actions">{managementActions}</div>
          <h3>Decision history and evidence</h3><ol className="nj-history">{detail.management.history.map(h => <li key={h.id}><strong>{h.action.replaceAll("_", " ")}</strong><p>{h.actor} / {h.previousState} to {h.nextState} / {h.createdAt.toISOString()}</p>{h.internalReason && <p>Management-only: {h.internalReason}</p>}{h.candidateMessage && <p>Candidate-visible: {h.candidateMessage}</p>}{h.evidence && <Disclosure title="Evaluation evidence"><pre>{JSON.stringify(JSON.parse(h.evidence), null, 2)}</pre></Disclosure>}<small>Audit event: {h.eventId}</small></li>)}</ol>{detail.management.nextRevision !== null && <Link href={href({ reference: detail.reference, historyBefore: String(detail.management.nextRevision) })}>Older history</Link>}
        </>}
      </>;
    }
    if (applicant || (adminApplications && detail)) return record();
    return <div className="nj-workspace"><header><p>AIRA Career Hub / Nice Jobs</p><h1>{detail ? detail.applicationId ?? "Draft application" : view === "opportunities" ? "Available jobs" : own ? "My Applications" : "Applications"}</h1></header>
      {links}
      {detail ? record() : <><AdminDirectoryFilters title="Find applications" active={["search", "versionId", "status", "interviewFrom", "interviewTo"].some(key => value(key))}><Form method="get" action={base} className="nj-filters"><WorkspaceReturnFields query={query} /><HiddenField name="view" value={view} />{!options && value("companyId") && <HiddenField name="companyId" value={value("companyId")} />}<TextField name="search" maxLength={120} defaultValue={value("search") ?? ""} label={own ? "Search" : "Application ID or candidate"} />{!opportunities && <ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
      options={[{ value: "", label: "All statuses" }, ...applicationStates.map(s => ({ value: s, label: s.replaceAll("_", " ") }))]} />}{options && <><ChoiceField name="companyId" defaultValue={value("companyId") ?? options.company.id} label="Company"
      options={[{ value: options.company.id, label: options.company.name }]} /><ChoiceField name="divisionId" defaultValue={value("divisionId") ?? ""} label="Division"
      options={[{ value: "", label: "All divisions" }, ...options.divisions.map(d => ({ value: d.id, label: d.name }))]} /><ChoiceField name="versionId" defaultValue={value("versionId") ?? ""} label="Job version"
      options={[{ value: "", label: "All job versions" }, ...options.versions.map(v => ({ value: v.id, label: `${v.title} / v${v.number}` }))]} /></>}{!own && <><TextField name="interviewFrom" type="date" defaultValue={value("interviewFrom")} label="Interview from (UTC)" /><TextField name="interviewTo" type="date" defaultValue={value("interviewTo")} label="Interview to (UTC)" /></>}<Button type="submit" color="primary" className="button">Filter</Button><Link href={href({ interviewFrom: undefined, interviewTo: undefined, status: undefined, search: undefined, versionId: undefined, cursor: undefined })}>Clear filters</Link></Form></AdminDirectoryFilters>
        {opportunities && <div className="nj-application-list">{!opportunities.records.length && <p>No published jobs are receiving applications.</p>}{opportunities.records.map(job => <article key={job.id}><h2>{job.title}</h2><p>{job.engagement.replaceAll("_", " ")}</p><p>{job.description}</p><OpportunityDisclosure roles={job.roles} disclosure={job.disclosure} />{hasAvailableRole(job.roles) ? <ApplicationCommand realm={realm} operation="CREATE" versionId={job.id} label="Start application" base={href({ view: "my-applications", versionId: undefined, status: undefined, search: undefined, divisionId: undefined })}><PostingRolePicker roles={job.roles} preferred={value("postingRoleId")}/><ChoiceField name="divisionId" required label="Business division"
      options={job.areas.map(a => ({ value: a.divisionId, label: a.division.name }))} /></ApplicationCommand> : <Link href={base + "?view=journey-map"}>View my journey</Link>}</article>)}</div>}
        {applications && <div className="nj-application-list">{!applications.records.length && <p>{own ? "No applications match these filters." : "No applications in your authorized scope match these filters."}</p>}{applications.records.map(a => <article key={a.reference}><h2><Link href={href({ reference: a.reference, cursor: undefined })}>{a.applicationId ?? "Draft application"}</Link></h2><h3>{a.title}</h3>{"candidate" in a && <p>{String(a.candidate)}</p>}<p>{a.company} / {a.division}</p><p>{a.submittedAt?.toISOString().slice(0, 10) ?? "Not submitted"}</p><strong>{a.status.replaceAll("_", " ")}</strong><p>{a.nextStep}</p></article>)}</div>}
        {(opportunities?.nextCursor || applications?.nextCursor) && <Link className="button button-secondary" href={href({ cursor: opportunities?.nextCursor ?? applications?.nextCursor ?? undefined })}>Next page</Link>}
      </>}
    </div>;
  } catch (e) {
    if (applicant) {
      const destination = href({ view: view === "apply" ? "apply" : "my-applications", reference: undefined, search: undefined, status: undefined, versionId: undefined, divisionId: undefined, companyId: undefined, interviewFrom: undefined, interviewTo: undefined });
      if (e instanceof AccessError) return <ApplicantError title="Application access unavailable" message="This application or workspace is unavailable to your account." destination={base + "?view=home"} action="Return to Today"/>;
      if (e instanceof ZodError) return <ApplicantError title="Check your application link" message="The filters or application reference could not be used." destination={destination} action="Reset view"/>;
      if (e instanceof NiceJobsUnavailable) return <ApplicantError title="Applications are temporarily unavailable" message="Try loading this workspace again." destination={href({ reference: value("reference"), cursor: value("cursor") })} action="Try again"/>;
    }
    if (e instanceof AccessError) return <section className="nj-workspace"><h1>Nice Jobs</h1><Feedback tone="danger">This view is not available to your account.</Feedback>{query.control !== "boss" && <Link href={`${base}?view=my-applications`}>My Applications</Link>} {query.control === "boss" && <Link href={`${base}?view=applications`}>Management applications</Link>}</section>;
    if (e instanceof NiceJobsUnavailable) return <section className="nj-workspace"><h1>Nice Jobs</h1><Feedback tone="danger">Nice Jobs is currently unavailable.</Feedback></section>;
    if (e instanceof ZodError) return <section className="nj-workspace"><h1>Applications</h1><Feedback tone="danger">Invalid filters or application reference.</Feedback><Link href={`${base}?view=${view}`}>Reset view</Link></section>;
    throw e;
  }
}
