import { futureChapters } from "@server/services/nicejobs/future-chapters";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { JobVersionList } from "./programme-management";
import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { randomUUID } from "node:crypto";
import { canUsePostingEditor } from "@server/services/nicejobs/admin-posting";
import { storedConfiguration } from "@server/services/nicejobs/programme-checklist";
import { AdminJobPosting } from "@client/app/app/nicejobs/admin-job-posting";
import { Archive, CirclePause, Send } from "lucide-react";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { RecordsTable } from "@client/components/ui/records-table";
import { Link } from "@client/components/ui/navigation";
import { WorkspaceReturnFields } from "@client/components/ui/workspace-return-fields";
import { niceJobsService as service } from "@server/services/nicejobs/service";
import { configurationSections, workerStates, NiceJobsUnavailable } from "@server/services/nicejobs/input";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { ConfigurationEditor } from "@client/app/app/nicejobs/configuration-editor";
import { RecruitmentConfiguration } from "@client/app/app/nicejobs/recruitment-configuration";
import { recruitmentService } from "@server/services/nicejobs/recruitment";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { TrainingConfiguration } from "@client/app/app/nicejobs/training-configuration";
import { OnboardingWorkspace } from "./onboarding-workspace";
import { employeeService } from "@server/services/nicejobs/employee";
import { AccessError } from "@server/services/authorization/engine";
import { ZodError } from "zod";
import { workspaceReturnKeys } from "@client/lib/workspace-navigation";
import { OpportunityEditor } from "@client/app/app/nicejobs/opportunity-editor";
import { OpportunityDisclosure } from "@client/app/app/nicejobs/opportunity-disclosure";
import { candidateDisclosure } from "@server/services/nicejobs/applications";
import { PreOfferEditor } from "@client/app/app/nicejobs/pre-offer-editor";
import { ProgrammeChecklist } from "@client/app/app/nicejobs/programme-checklist";
import { ProgrammeEditor } from "@client/app/app/nicejobs/programme-editor";

import { JobTemplateLibrary } from "./job-template-library";
import { adminJobTools } from "./admin-job-tools";
import { JobTemplateDetails } from "./job-template-details";
import { JobSetupPicker, type JobSetupSection } from "@client/app/app/nicejobs/job-setup-picker";
import { JobDraftFields } from "@client/app/app/nicejobs/job-draft-fields";
import templateStyles from "@client/app/app/nicejobs/job-templates.module.css";

export async function NiceJobsWorkspace({ userId, realm, base, query, canReadJobLevels, canReadVersions }: { canReadJobLevels?: boolean; canReadVersions?: boolean; userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = value("view") ?? "templates", mode = ["published", "drafts", "workforce"].includes(view) ? view : "templates";
  const adminJobs = realm === "jobs" && value("control") === "boss" && mode !== "workforce";
  try {
    const trainingNavigation = await onboardingService.navigation(userId);
    const employeeNavigation = await employeeService.navigation(userId);
    const options = await service.options(userId).catch(error => {
      if (error instanceof AccessError && !value("view") && !value("versionId") && trainingNavigation.reviews) return null;
      throw error;
    });
    if (!options) return <OnboardingWorkspace userId={userId} realm={realm} base={base} query={{ ...query, view: "my-reviews" }} />;
    if (!value("view") && !value("versionId") && !options.readJobs && trainingNavigation.reviews) return <OnboardingWorkspace userId={userId} realm={realm} base={base} query={{ ...query, view: "my-reviews" }} />;
    const filters = { ...(value("companyId") ? { companyId: value("companyId") } : {}), ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), ...(value("jobId") ? { jobId: value("jobId") } : {}), search: value("search") ?? "", ...(value("cursor") ? { after: value("cursor") } : {}), ...(mode === "workforce" ? { ...(value("assignmentStatus") ? { assignmentStatus: value("assignmentStatus") } : {}), ...(value("lifecycle") ? { lifecycle: value("lifecycle") } : {}) } : { ...(mode === "published" ? { status: "PUBLISHED" } : mode === "drafts" ? { status: "DRAFT" } : value("status") ? { status: value("status") } : {}) }) };
    const href = (changes: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const key of ["view", "companyId", "divisionId", "jobId", "search", "status", "assignmentStatus", "lifecycle", ...workspaceReturnKeys]) if (value(key)) p.set(key, value(key)!); for (const [k, v] of Object.entries(changes)) { if (v) p.set(k, v); else p.delete(k); } return `${base}?${p}`; };
    const composing = adminJobs && value("compose") === "new" && options.divisions.some(d => options.createIds.includes(d.id)) && !value("versionId");
    const collection = adminJobs && !composing && !value("versionId") && mode === "templates";
    const levelsOpen = collection && canReadJobLevels && value("section") === "levels";
    const versionsOpen = collection && canReadVersions && value("section") === "versions";
    const jobs = options.readJobs && !levelsOpen && !versionsOpen && !(adminJobs && (value("versionId") || composing)) ? await service.jobs(userId, mode === "workforce" ? { ...(value("divisionId") ? { divisionId: value("divisionId") } : {}), status: "PUBLISHED" } : filters, adminJobs ? "desc" : "asc") : null;
    const workers = mode === "workforce" ? await service.workforce(userId, filters) : null;
    const detail = value("versionId") ? await service.detail(userId, value("versionId")!) : null;
    const v = detail?.version;
    if (adminJobs && v && !(value("section") === "setup" && value("editor") === "training-setup") && v.status === "DRAFT" && !v.publishedAt && v.template.status !== "ARCHIVED" && canUsePostingEditor(v) &&
        options.postingEditIds.includes(v.areas[0].divisionId) && (v.configuration || detail?.capabilities.edit)) {
      const terms = storedConfiguration(v.configuration)?.posting;
      return <div className={templateStyles.workspace}>
        <header className={templateStyles.detailHeader}><AdminNavLink back href={href({cursor: value("cursor")})}>Back to job postings</AdminNavLink><h1>Edit job draft</h1></header>
        <AdminJobPosting programmes={options.admissionProgrammes} base={base} code={v.template.code} levelJobs={options.levelJobs} key={v.id + ":" + v.revision + ":" + options.levelJobs.join(",")} postingKey={randomUUID()} id={v.id} revision={v.revision} selectedDivision={v.areas[0].divisionId} library={await service.postingLibrary(userId)}
          divisions={options.divisions.filter(d => options.postingEditIds.includes(d.id))}
          publishIds={(v.configuration || detail?.capabilities.publish) && options.postingPublishIds.includes(v.areas[0].divisionId) ? options.postingPublishIds : []}
          initial={{ ...terms, title: v.title, description: v.description ?? "", engagement: v.engagement }}/>
      </div>;
    }
    const requestedSection = value("section") ?? (value("managerSearch") ? "setup" : "overview");
    const section = requestedSection === "publication" || requestedSection === "setup" ? requestedSection : "overview";
    const canEditDraft = Boolean(v && detail?.capabilities.edit && !v.publishedAt && v.status === "DRAFT" && (!adminJobs || v.template.status !== "ARCHIVED"));
    const scopedListingDraft = adminJobs && v && v.status === "DRAFT" && !v.publishedAt && v.template.status !== "ARCHIVED" &&
      !canEditDraft && v.areas.every(area => options.postingEditIds.includes(area.divisionId));
    const showEditors = canEditDraft && (!adminJobs || section === "setup");
    const setupChoices = v && showEditors ? await service.opportunityOptions(userId, v.id, value("managerSearch") ?? "") : null;
    const trainingAccess = v && canEditDraft && (!adminJobs || section !== "overview") ? await onboardingService.configurationAccess(userId, v.id) : null;
    const selectedDivision = value("divisionId");
    const people = mode === "workforce" && selectedDivision && options.assignIds.includes(selectedDivision) ? await service.people(userId, selectedDivision, value("personSearch") ?? "", value("peopleCursor")) : null;
    if (adminJobs && !detail) {
      const library = composing ? await service.postingLibrary(userId) : [];
      const levels = levelsOpen ? await futureChapters.read(userId, true) : undefined;
      const versions = versionsOpen ? await niceJobsControlPanel.programmes(userId, {
        companyId: options.companyId, divisionId: selectedDivision,
      }, value("after")) : undefined;
      return <JobTemplateLibrary canReadJobLevels={canReadJobLevels} levels={levels} canReadVersions={canReadVersions}
        versions={versions && <JobVersionList page={versions} versionsHref={href({section: "versions"})}
          versionLink={(id, suffix = "") => href({versionId: id}) + suffix}/>} mode={mode} jobs={jobs} options={options} query={query} href={href} base={base} compose={composing} library={library}/>;
    }
    const directPublish = adminJobs && detail?.capabilities.publish && v?.engagement !== "INDEPENDENT_PARTNER";
    const publicationActions = !v || !detail || v.template.status === "ARCHIVED" ? [] : [
      ...(!directPublish && !v.publishedAt && v.status === "DRAFT" && detail.capabilities.edit && (!detail.setup.required || detail.setup.ready) ? [["PENDING_VERIFICATION", "Ready for review", v.revision]] : []),
      ...(!v.publishedAt && ["REVIEW", "PENDING_VERIFICATION", "APPROVED"].includes(v.status) && detail.capabilities.edit ? [["DRAFT", "Return to draft", v.revision]] : []),
      ...(!directPublish && !v.publishedAt && ["DRAFT", "REVIEW", "PENDING_VERIFICATION"].includes(v.status) && detail.capabilities.publish && (!detail.setup.required || detail.capabilities.programmeApproval && ["REVIEW", "PENDING_VERIFICATION"].includes(v.status)) && (v.template.visibility !== "PUBLIC" && !candidateDisclosure(v.configuration) || !detail.publicationIssues.length) ? [["APPROVED", "Approve for publication", v.revision]] : []),
      ...((!v.publishedAt && (v.status === "APPROVED" || directPublish && ["DRAFT", "REVIEW", "PENDING_VERIFICATION"].includes(v.status)) || v.template.status === "PAUSED" && (!detail.setup.required || v.template.publishedVersionId === v.id)) && detail.capabilities.publish && (!detail.setup.required || detail.setup.ready) && (v.template.visibility !== "PUBLIC" || !detail.publicationIssues.length) ? [["PUBLISHED", "Publish", v.publishedAt ? v.template.revision : v.revision]] : []),
      ...(v.publishedAt && v.template.status === "PUBLISHED" && detail.capabilities.pause ? [["PAUSED", "Pause", v.template.revision]] : []),
      ...(detail.capabilities.archive ? [["ARCHIVED", "Archive", v.template.revision]] : [])
    ];
    const fields = (edit = false) => <><TextField name="title" maxLength={200} isRequired defaultValue={edit ? v?.title : ""} label="Job title" />{!edit && <><TextField name="code" isRequired maxLength={40} pattern="[A-Z0-9][A-Z0-9_-]+" label="Job code" /><ChoiceField name="visibility" label="Visibility"
      options={[{ value: "INTERNAL", label: "Internal" }, { value: "PUBLIC", label: "Public when published" }]} /></>}
      <ChoiceField name="engagement" defaultValue={edit ? v?.engagement : "NOT_CONFIRMED"} label="Engagement"
      options={[{ value: "NOT_CONFIRMED", label: "Pending confirmation" }, { value: "PERFORMANCE_BASED", label: "Performance-based" }, { value: "PART_TIME_INCENTIVE", label: "Part-time / incentive-based" }, { value: "PART_TIME", label: "Part-time" }, { value: "FULL_TIME", label: "Full-time" }, { value: "CONTRACT", label: "Contract" }, { value: "INTERNSHIP", label: "Internship" }, { value: "INDEPENDENT_PARTNER", label: "Independent partner mission" }]} />
      <fieldset><legend>Business areas</legend>{options.divisions.filter(d => (edit ? detail?.capabilities.edit : options.createIds.includes(d.id))).map(d => <Checkbox key={d.id} className="nj-check" name="divisionIds" value={d.id} defaultSelected={edit && v?.areas.some(a => a.divisionId === d.id)}>{d.name}</Checkbox>)}</fieldset>
      <TextField name="context" maxLength={500} defaultValue={edit ? v?.context ?? "" : ""} label="Department / context" /><TextAreaField name="description" maxLength={4000} defaultValue={edit ? v?.description ?? "" : ""} label="Description" /></>;
    let detailContent;
    if (v && detail) {
      const initial = (showEditors || !adminJobs) && v.configuration ? JSON.parse(v.configuration) : null;
      const openEditor = adminJobs ? value("editor") ?? (value("managerSearch") ? "opportunity-setup" : undefined) : undefined;
      const config = storedConfiguration(v.configuration);
      const editorSections: (JobSetupSection & { legacyTitle?: string })[] = [];
      if (showEditors && setupChoices) {
        if (adminJobs) editorSections.push({
          id: "job-basics", group: "Posting", label: "Job details",
          content: <div className={templateStyles.basicsForm}>
            <JobForm realm={realm} operation="edit" id={v.id} revision={v.revision} label="Save job details">
              <JobDraftFields key={v.revision} divisions={options.divisions.map(({id, name}) => ({id, name}))}
                canAddBusinessArea={options.canAddBusinessArea}
                initial={{title:v.title, description:v.description, engagement:v.engagement, context:v.context, divisionIds:v.areas.map(area => area.divisionId)}}/>
            </JobForm>
          </div>,
        });
        if (!adminJobs) editorSections.push({
          id: "application-setup", group: "Hiring", label: "Application and screening", legacyTitle: "Application and screening configuration",
          content: <ConfigurationEditor realm={realm} versionId={v.id} revision={v.revision} initial={initial}/>,
        });
        if (!adminJobs && detail.capabilities.orientation) editorSections.push({
          id: "orientation-setup", group: "Training", label: "Pre-offer orientation and policies",
          content: <PreOfferEditor realm={realm} versionId={v.id} revision={v.revision} initial={initial}/>,
        });
        editorSections.push({
          id: "opportunity-setup", group: "Posting", label: "Employer and working terms", legacyTitle: "Edit employer and opportunity terms",
          content: <>
            <Form method="get" className="nj-filters">
              <WorkspaceReturnFields query={query}/>
              {adminJobs && <><HiddenField name="section" value="setup"/><HiddenField name="editor" value="opportunity-setup"/>
                {["search","status","jobId"].map(key => value(key) ? <HiddenField key={key} name={key} value={value(key)}/> : null)}</>}
              <HiddenField name="view" value={adminJobs ? mode : "templates"}/><HiddenField name="versionId" value={v.id}/>
              <HiddenField name="companyId" value={options.companyId}/>
              {selectedDivision && <HiddenField name="divisionId" value={selectedDivision}/>}
              <TextField name="managerSearch" maxLength={200} defaultValue={value("managerSearch") ?? ""} label="Find manager or reviewer"/>
              <Button color="primary" className="button" type="submit">Search</Button>
            </Form>
            <OpportunityEditor templateCode={v.template.code} key={v.revision} realm={realm} versionId={v.id} revision={v.revision} initial={initial} choices={setupChoices}/>
          </>,
        });
        if (detail.capabilities.programme) editorSections.push({
          id: "programme-setup", group: "Hiring", label: "Managers and approvals", legacyTitle: "Manager, reviewers and programme approvals",
          content: <ProgrammeEditor key={v.revision} realm={realm} versionId={v.id} revision={v.revision} initial={initial} accounts={setupChoices.accounts}/>,
        });
        if (trainingAccess && (trainingAccess.orientation || trainingAccess.ojt)) editorSections.push({
          id: "training-setup", group: "Training", label: "Training and readiness", legacyTitle: "Orientation, training curriculum and readiness",
          content: <>
            {!adminJobs && <Link href={href({view:"content-management",kind:"RESOURCE",companyId:options.companyId,versionId:undefined})}>Upload and review training files</Link>}
            <TrainingConfiguration key={v.revision} realm={realm} versionId={v.id} revision={v.revision} initial={initial} access={trainingAccess} jobCode={v.template.code}
              resources={await service.trainingResources(userId, v.id)} accounts={setupChoices.accounts}/>
          </>,
        });
        if (!adminJobs) editorSections.push({
          id: "interview-setup", group: "Hiring", label: "Interviews and offers", legacyTitle: "Interview, approval and offer configuration",
          content: <RecruitmentConfiguration key={v.revision} realm={realm} versionId={v.id} revision={v.revision} initial={initial}
            choices={await recruitmentService.configurationChoices(userId, v.id)}/>,
        });
      }
      const draftEditors = editorSections.length > 0 && (adminJobs
        ? <JobSetupPicker key={v.id + ":" + (openEditor ?? "job-basics")} sections={editorSections} initialEditor={openEditor}/>
        : editorSections.map(section => <Disclosure key={section.id} id={section.id} title={section.legacyTitle ?? section.label}>{section.content}</Disclosure>));
      const audience = !v.template.publishedVersionId && ["DRAFT", "REVIEW", "PENDING_VERIFICATION"].includes(v.template.status) && detail.capabilities.publish && <Disclosure title="Publication audience"><JobForm realm={realm} operation="job-visibility" id={v.id} revision={v.template.revision} label="Save audience" confirm><ChoiceField name="to" defaultValue={v.template.visibility} label="Audience"
      options={[{ value: "INTERNAL", label: "Internal" }, { value: "PUBLIC", label: "Public when published" }]} /><TextAreaField name="reason" isRequired maxLength={1000} label="Reason" /></JobForm></Disclosure>;
      const canCreateVersion = v.publishedAt && v.template.status !== "ARCHIVED" && (adminJobs
        ? v.template.publishedVersionId === v.id && v.areas.every(area => options.postingEditIds.includes(area.divisionId)) : detail.capabilities.edit);
      const canUnarchive = adminJobs && detail.capabilities.unarchive;
      const transitions = <>
          {canUnarchive && <Disclosure title="Unarchive job"><JobForm realm={realm} operation="unarchive" id={v.id} revision={v.template.revision} label="Unarchive and return to draft" confirm>
            <TextField name="reason" isRequired maxLength={1000} label="Reason"/>
          </JobForm></Disclosure>}
          {canCreateVersion && !adminJobs && <JobForm realm={realm} operation="version" id={v.id} revision={v.template.revision} label="Create new version" />}
          {publicationActions.map(([to, label, revision]) => {
            const actionLabel = adminJobs && to === "ARCHIVED" ? "Archive job" : adminJobs && to === "PAUSED" ? "Pause published job" :
              adminJobs && to === "PUBLISHED" ? (v.publishedAt ? "Resume publication" : "Publish job") : String(label);
            const showDestinations = adminJobs && to === "PUBLISHED" && !v.publishedAt && v.template.visibility === "PUBLIC" && v.engagement !== "INDEPENDENT_PARTNER";
            const form = <JobForm key={String(to)} realm={realm} operation="job-state" id={v.id} revision={Number(revision)} label={actionLabel} confirm>
              <HiddenField name="to" value={String(to)}/>
              {showDestinations && <p>Each published job appears in Your Levels. Set the order and lesson deadlines in Job postings → Job levels.</p>}
              <TextField name="reason" isRequired maxLength={1000} label="Reason"/>
            </JobForm>;
            const Icon = to === "ARCHIVED" ? Archive : to === "PAUSED" ? CirclePause : Send;
            return adminJobs ? <Disclosure key={String(to)} title={actionLabel} icon={<Icon size={17} aria-hidden="true"/>}>{to === "ARCHIVED" && <p>Archiving closes the job across all versions.</p>}{form}</Disclosure> : form;
          })}
      </>;
      if (adminJobs) {
        const targets = canEditDraft ? ["opportunity-setup", ...(detail.capabilities.programme ? ["programme-setup"] : []),
          ...(trainingAccess?.ojt ? ["training-setup"] : [])] : [];
        const restoreLabel = canUnarchive ? "Unarchive to edit" : publicationActions.some(([to]) => to === "DRAFT") ? "Return to draft to edit" : null;
        const editAction = canCreateVersion
          ? <JobForm realm={realm} operation="edit-published-job" id={v.id} revision={v.template.revision} label="Edit job in draft"/>
          : restoreLabel && section !== "publication" && <Link href={href({versionId:v.id, section:"publication"}) + "#job-publication"}>{restoreLabel}</Link>;
        const tools = await adminJobTools({ userId, base, query, version: v, href, canReadJobLevels });
        return <JobTemplateDetails tools={tools} base={base} detail={detail} section={section} canEdit={Boolean(canEditDraft || scopedListingDraft)} editAction={editAction} backHref={value("fromLevels") === "1" && canReadJobLevels ? href({view:"templates", section:"levels", focusJob:tools?.jobKey}) + "#selected-job" : href({cursor: value("cursor")})}
          library={!tools?.panel && section === "overview" && config?.posting?.roles?.some(role => role.resources?.some(item => item.kind === "library")) ? await service.postingPreviews(userId, v.id, tools?.jobKey) : []}
          sectionHref={(destination, editor) => href({versionId:v.id, section:destination, jobKey:tools?.jobKey, fromLevels:value("fromLevels"), editor, cursor: value("cursor")}) + (editor ? "#" + editor : "")}
          versionsHref={href({view:"templates", jobId:v.templateId, search:undefined, status:undefined, divisionId:undefined})}
          editors={scopedListingDraft ? <><h2>Edit job details</h2><JobForm realm={realm} operation="edit-listing" id={v.id} revision={v.revision} label="Save job details">
            <TextField name="title" label="Job title" defaultValue={v.title} maxLength={200} isRequired/>
            <TextAreaField name="description" label="Job description" defaultValue={v.description ?? ""} maxLength={4000}/>
          </JobForm></> : draftEditors} targets={targets} actions={Boolean(audience || canUnarchive || publicationActions.length) && <>{audience}{transitions}</>}/>;
      }
      detailContent = <><Link href={href({ versionId: undefined })}>Back to job list</Link><dl className="nj-detail"><dt>Job</dt><dd>{v.template.code} / v{v.number}</dd><dt>Company</dt><dd>{v.template.company.name}</dd><dt>Business areas</dt><dd>{v.areas.map(a => a.division.name).join(" / ")}</dd><dt>Engagement</dt><dd>{v.engagement === "PART_TIME_INCENTIVE" ? "Part-time / incentive-based" : v.engagement.replaceAll("_", " ")}</dd><dt>Status</dt><dd>{v.publishedAt ? v.template.publishedVersionId !== v.id ? "Historical published version" : v.template.status : v.status}</dd><dt>Description</dt><dd>{v.description || "Not configured yet"}</dd></dl>
        <ProgrammeChecklist setup={detail.setup} status={v.publishedAt ? v.template.publishedVersionId !== v.id ? "HISTORICAL" : v.template.status : v.template.status === "ARCHIVED" ? "ARCHIVED" : v.status} targets={!v.publishedAt && v.status === "DRAFT" && detail.capabilities.edit ? ["opportunity-setup", ...(detail.capabilities.programme ? ["programme-setup"] : []), ...(trainingAccess?.ojt ? ["training-setup"] : [])] : []} />
        <section><h2>Opportunity terms</h2><OpportunityDisclosure disclosure={candidateDisclosure(v.configuration)} /></section>
        {!detail.setup.required && (v.template.visibility === "PUBLIC" || candidateDisclosure(v.configuration)) && !!detail.publicationIssues.length && <section><h2>Before publishing</h2><ul>{detail.publicationIssues.map(issue => <li key={issue}>{issue}</li>)}</ul></section>}
        {draftEditors}{audience}<div className="nj-actions">{canEditDraft && <Disclosure title="Edit draft"><JobForm realm={realm} operation="edit" id={v.id} revision={v.revision}>{fields(true)}</JobForm></Disclosure>}{transitions}</div>
        <h2>Configuration</h2><dl className="nj-detail">{configurationSections.map(key => <div key={key}><dt>{key.replace(/([A-Z])/g, " $1")}</dt><dd>{initial && (initial[key]?.reference || initial[key] && "Configured") || "Not configured yet"}</dd></div>)}</dl>
      </>;
    }
    return <div className="nj-workspace"><header><p>AIRA Career Hub / Nice Jobs</p><h1>{v ? v.title : mode === "workforce" ? "Workforce" : "Job postings"}</h1><p>{options.companyName}</p></header>
      <nav aria-label="Nice Jobs">{[["templates", "Job postings"], ["published", "Published Jobs"], ["drafts", "Drafts"], ["workforce", "Workforce"]].filter(([key]) => key === "workforce" ? options.readWorkers : options.readJobs).map(([key, label]) => <Link key={key} href={href({ view: key, versionId: undefined, cursor: undefined })} aria-current={mode === key ? "page" : undefined}>{label}</Link>)}</nav>
      <nav aria-label="Application workspaces"><Link href={href({ view: "opportunities", versionId: undefined })}>Available jobs</Link><Link href={href({ view: "my-applications", versionId: undefined })}>My Applications</Link><Link href={href({ view: "applications", versionId: undefined })}>Applications</Link></nav>
      <nav aria-label="Training workspaces">{[["my-onboarding", "My Onboarding", trainingNavigation.own], ["onboarding", "Onboarding", trainingNavigation.manage], ["my-reviews", "My Reviews", trainingNavigation.reviews]].filter(([, , allowed]) => allowed).map(([view, label]) => <Link key={String(view)} href={href({ view: String(view), versionId: undefined, status: undefined, cursor: undefined })}>{label}</Link>)}</nav>
      <nav aria-label="Active workforce">{employeeNavigation.worker && <Link href={href({ view: "my-day", versionId: undefined, cursor: undefined })}>My Day</Link>}{employeeNavigation.manage && <Link href={href({ view: "active-workforce", versionId: undefined, cursor: undefined, status: undefined })}>Active Workforce</Link>}{employeeNavigation.command && <Link href={href({ view: "workforce-command", versionId: undefined, cursor: undefined, status: undefined })}>Command Center</Link>}{employeeNavigation.activate && <Link href={href({ view: "activation", versionId: undefined, cursor: undefined, status: undefined })}>Ready for Activation</Link>}</nav>
      {detailContent ?? <><Form method="get" className="nj-filters"><WorkspaceReturnFields query={query} /><HiddenField name="view" value={mode} /><ChoiceField name="companyId" defaultValue={value("companyId") ?? options.companyId} label="Company"
      options={[{ value: options.companyId, label: options.companyName }]} /><ChoiceField name="divisionId" defaultValue={selectedDivision ?? ""} label="Division"
      options={[{ value: "", label: "Authorized divisions" }, ...options.divisions.map(d => ({ value: d.id, label: d.name }))]} /><TextField name="search" maxLength={200} defaultValue={value("search") ?? ""} label="Search" />{mode === "workforce" ? <><ChoiceField name="jobId" defaultValue={value("jobId") ?? ""} label="Job"
      options={[{ value: "", label: "All authorized jobs" }, ...(jobs?.records.map(j => ({ value: j.templateId, label: j.title })) ?? [])]} /><ChoiceField name="assignmentStatus" defaultValue={value("assignmentStatus") ?? ""} label="Assignment"
      options={[{ value: "", label: "All statuses" }, ...["PREPARED", "ACTIVE", "SUSPENDED", "ENDED"].map(s => ({ label: s }))]} /><ChoiceField name="lifecycle" defaultValue={value("lifecycle") ?? ""} label="Lifecycle"
      options={[{ value: "", label: "All stages" }, ...workerStates.map(s => ({ label: s }))]} /></> : mode === "templates" && <ChoiceField name="status" defaultValue={value("status") ?? ""} label="Status"
      options={[{ value: "", label: "All statuses" }, ...["DRAFT", "REVIEW", "PENDING_VERIFICATION", "APPROVED", "PUBLISHED", "PAUSED", "ARCHIVED"].map(s => ({ label: s }))]} />}<Button color="primary" className="button" type="submit">Filter</Button><Link href={`${base}?view=${mode}`}>Clear</Link></Form>
        <div className="table-scroll" role="region" aria-label={mode === "workforce" ? "Workforce records" : "Job postings"} tabIndex={0}><RecordsTable className="business-table" label={mode === "workforce" ? "Workforce records" : "Job postings"} columns={(workers ? ["Worker", "Job / Version", "Company", "Division", "Assignment", "Lifecycle", "Start date", "Manager", "Next stage"] : ["Job / Code", "Company", "Business areas", "Engagement", "Version", "Status", "Created", "Updated"])}
      rows={(workers ? workers.records.map(w => ({ key: w.id, cells: [w.profile.person.displayName, <>{w.version.title} / v{w.version.number}</>, w.version.template.company.name, w.division.name, w.status, w.lifecycle, w.startDate ? w.startDate.toISOString().slice(0, 10) + " UTC" : "Not configured yet", w.manager?.displayName ?? "Unassigned", workers.transitionIds.includes(w.division.id) && w.lifecycle !== "EXITED" && <JobForm realm={realm} operation="lifecycle" id={w.id} revision={w.revision} label="Record stage" confirm><ChoiceField name="to" label="Next stage"
      options={({ APPLICANT: ["APPROVED"], APPROVED: ["OFFERED"], OFFERED: ["OFFER_ACCEPTED"], OFFER_ACCEPTED: ["ORIENTATION"], ORIENTATION: ["OJT"], OJT: ["ACTIVE"], ACTIVE: ["SUSPENDED"], SUSPENDED: ["ACTIVE"] }[w.lifecycle] ?? []).map(s => ({ label: s }))} /><TextField name="reason" isRequired maxLength={1000} label="Reason / evidence" /></JobForm>] })) : jobs?.records.map(j => ({ key: j.id, cells: [<><Link href={href({ versionId: j.id })}>{j.title}</Link><br />{j.template.code}</>, j.template.company.name, j.areas.map(a => a.division.name).join(" / "), j.engagement === "PART_TIME_INCENTIVE" ? "Part-time / incentive-based" : j.engagement, <>v{j.number}</>, j.publishedAt ? j.template.publishedVersionId !== j.id ? "Historical published version" : j.template.status : j.template.status === "ARCHIVED" ? "ARCHIVED" : j.status, <>{j.createdAt.toISOString().slice(0, 10)} UTC</>, <>{j.updatedAt.toISOString().slice(0, 10)} UTC</>] }))) ?? []} /></div>
        {!(workers?.records.length ?? jobs?.records.length) && <p>{mode === "workforce" ? "No workforce assignments in this scope." : !options.readJobs ? "Job postings are not authorized for this account." : "No job postings match this view."}</p>}
        {(workers?.nextCursor ?? jobs?.nextCursor) && <Link href={href({ cursor: workers?.nextCursor ?? jobs?.nextCursor ?? undefined })}>Next page</Link>}
        {mode !== "workforce" && <p>More jobs coming soon</p>}
        {options.canCreate && mode === "templates" && (value("control") !== "boss" || realm === "jobs") && <Disclosure title="Create draft job"><JobForm realm={realm} operation="create">{fields()}</JobForm></Disclosure>}
        {mode === "workforce" && people && <section><h2>Prepare assignment</h2><Form method="get"><WorkspaceReturnFields query={query} /><HiddenField name="companyId" value={options.companyId} /><HiddenField name="view" value="workforce" /><HiddenField name="divisionId" value={selectedDivision} /><TextField name="personSearch" maxLength={200} defaultValue={value("personSearch") ?? ""} label="Find existing person" /><Button color="primary" className="button" type="submit">Search people</Button></Form>{people.nextCursor && <Link href={href({ peopleCursor: people.nextCursor, personSearch: value("personSearch") })}>Next people</Link>}<JobForm realm={realm} operation="assign" label="Prepare assignment" confirm><HiddenField name="divisionId" value={selectedDivision} /><ChoiceField name="personId" required label="Worker"
      options={[{ value: "", label: "Select person" }, ...people.records.map(p => ({ value: p.id, label: p.displayName }))]} /><ChoiceField name="versionId" required label="Published job"
      options={[{ value: "", label: "Select job" }, ...(jobs?.records.filter(j => j.template.publishedVersionId === j.id).map(j => ({ value: j.id, label: `${j.title} / v${j.number}` })) ?? [])]} /><ChoiceField name="managerId" label="Manager"
      options={[{ value: "", label: "Unassigned" }, ...people.records.map(p => ({ value: p.id, label: p.displayName }))]} /></JobForm></section>}
      </>}
    </div>;
  } catch (e) {
    if (e instanceof NiceJobsUnavailable) return <section><h1>Nice Jobs</h1><Feedback tone="danger">Nice Jobs is currently unavailable. Its company and Career Hub configuration require review.</Feedback></section>;
    if (e instanceof AccessError) return <section><h1>Nice Jobs</h1><Feedback tone="danger">This view is not authorized for your current account and scope.</Feedback></section>;
    if (e instanceof ZodError) return <section><h1>Nice Jobs</h1><Feedback tone="danger">These filters are invalid.</Feedback><Link href={base}>Reset filters</Link></section>;
    throw e;
  }
}
