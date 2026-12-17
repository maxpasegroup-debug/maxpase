"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Save, Send } from "lucide-react";
import { educationLevels, matchQualifications, type JobMatchCriteria } from "@client/lib/job-offer-matching";
import { initialJourneyJobs, journeyJobKey } from "@client/lib/journey-job-placement";
import { journeyLevelCount } from "@client/lib/job-level-requirement";
import { durationUnits, formatProgrammeDuration, formatJobBonus, type ProgrammeDuration } from "@client/lib/posting-terms";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Button } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { NativeSelect, TextField, TextAreaField } from "@client/components/ui/form-fields";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import type { PostingRole } from "@server/services/nicejobs/admin-posting";
import type { PostingLibraryChoice } from "@server/services/nicejobs/posting-resources";
import { niceJobsAction } from "@server/view-actions/ssr-function";
import { PostingResourceEditor } from "./posting-resource-editor";
import { postingIssues, type PostingIssue, type PostingValues, type RoleFields } from "./posting-review";
import styles from "./job-templates.module.css";

const empty: PostingValues = { title: "", description: "", engagement: "NOT_CONFIRMED", location: "", workArrangement: "PENDING",
  eligibility: "", compensation: "", companyName: "" };
const types = [
  ["NOT_CONFIRMED", "Select a job type"], ["FULL_TIME", "Full-time"], ["PART_TIME", "Part-time"], ["CONTRACT", "Contract"],
  ["INTERNSHIP", "Internship"], ["PERFORMANCE_BASED", "Performance-based"], ["PART_TIME_INCENTIVE", "Part-time with incentives"],
];
const arrangements = [["PENDING", "Select an arrangement"], ["ONSITE", "On-site"], ["REMOTE", "Remote"], ["HYBRID", "Hybrid"]];
const levels = Array.from({ length: journeyLevelCount }, (_, i) => i + 1);

export function AdminJobPosting({ base, postingKey, divisions, selectedDivision, publishIds, offerIssueIds, initial, id, code, library = [], programmes = [], levelJobs = initialJourneyJobs, revision = 0 }: {
  base: string; postingKey: string; divisions: { id: string; name: string }[]; selectedDivision?: string; publishIds: string[]; offerIssueIds: string[];
  code?: string; levelJobs?: (string | null)[]; library?: PostingLibraryChoice[]; programmes?: { id: string; name: string }[];
  initial?: Partial<PostingValues> & { roles?: PostingRole[]; incentives?: string; matching?: JobMatchCriteria; programmeDuration?: ProgrammeDuration }; id?: string; revision?: number;
}) {
  const [state, action, pending] = useActionState(niceJobsAction, {});
  const [written, setValues] = useState({ ...empty, ...initial, durationAmount: String(initial?.programmeDuration?.amount ?? "") });
  const [durationUnit, setDurationUnit] = useState<ProgrammeDuration["unit"]>(initial?.programmeDuration?.unit ?? "days");
  const [division, setDivision] = useState(divisions.find(d => d.id === selectedDivision)?.id ?? (divisions.length === 1 ? divisions[0].id : ""));
  const canIssueOffers = offerIssueIds.includes(division);
  const [preferAutomatic, setAutomatic] = useState(!!initial?.matching || !initial?.eligibility);
  const allowAutomatic = canIssueOffers || !publishIds.includes(division) || !!initial?.matching;
  const automatic = preferAutomatic && allowAutomatic;
  const [criteria, setCriteria] = useState<JobMatchCriteria>(initial?.matching ?? { education: null, minimumDailyMinutes: 0 });
  const values = automatic ? { ...written, eligibility: matchQualifications(criteria) } : written;
  const liveLevel = (roleId: string) => levelJobs.findIndex(key => code && (key === journeyJobKey(code, roleId) ||
    (key === code && roleId === initial?.roles?.[0]?.id))) + 1;
  const [roles, setRoles] = useState<RoleFields[]>(() => (initial?.roles ?? [{
    id: postingKey, title: initial?.title ?? "", incentive: initial?.incentives ?? "", slots: null
  }]).map(role => ({ ...role, bonusAmount: role.bonus?.amountINR ?? "", bonusCondition: role.bonus?.condition ?? "",
    placement: String(role.journeyLevel ?? liveLevel(role.id)), minimumCompletedLevels: String(role.minimumCompletedLevels ?? 0), resources: role.resources ?? [], slots: String(role.slots ?? "") })));
  const [review, setReview] = useState(false);
  const [draftIssues, setDraftIssues] = useState(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const issues = postingIssues(review ? "publish" : "draft", values, division, roles, levelJobs, library, code);
  const canPublish = publishIds.includes(division) && (!automatic || canIssueOffers);
  const updateRole = (roleId: string, field: Exclude<keyof RoleFields,"id"|"resources"|"programmeIds">, value: string) =>
    setRoles(current => current.map(row => row.id === roleId ? { ...row, [field]: value } : row));
  const field = (name: keyof PostingValues) => ({ id: name, name, value: values[name], onValueChange: (value: string) => setValues(previous => ({ ...previous, [name]: value })) });
  function openReview() {
    setDraftIssues(false);
    setReview(true);
    requestAnimationFrame(() => reviewHeading.current?.focus());
  }
  function edit(fieldId: string) {
    setReview(false);
    requestAnimationFrame(() => {
      const control = document.getElementById(fieldId);
      for (let parent = control?.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      control?.focus();
    });
  }
  function fixes(items: PostingIssue[]) {
    return <div className={styles.postingFixes} role="status">
      <h3>{review ? "Before you publish" : "Before you save"}</h3>
      <ul>{items.map((issue, i) => <li key={issue.field + i}><Button type="button" variant="light" onPress={() => edit(issue.field)}>
        {issue.label}<ArrowRight size={14} aria-hidden="true"/></Button></li>)}</ul>
    </div>;
  }
  return <div className={styles.editor}><Form className="nj-form" action={action} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.value : "";
    if (intent !== "draft" && (intent !== "publish" || !review)) { openReview(); return; }
    const missing = postingIssues(intent, values, division, roles, levelJobs, library, code);
    if (missing.length) {
      if (intent === "draft") { setReview(false); setDraftIssues(true); edit(missing[0].field); }
      return;
    }
    if (intent === "publish" && !canPublish) return;
    const data = new FormData(event.currentTarget);
    data.set("intent", intent);
    startTransition(() => action(data));
  }}>
    <HiddenField name="realm" value="jobs"/><HiddenField name="operation" value="admin-posting"/>
    <HiddenField name="postingKey" value={postingKey}/><HiddenField name="revision" value={revision}/>
    {levelJobs.map((key, i) => <HiddenField key={i} name="expectedJourney" value={key ?? ""}/>)}
    {id && <HiddenField name="id" value={id}/>}
    <div hidden={review} className={styles.postingEdit}>
      <div className={styles.formFields}>
        <section><h2>Posting details</h2><div className={styles.fieldGrid}>
          <TextField label="Company" isRequired maxLength={200} {...field("companyName")}/>
          {divisions.length === 1 ? <HiddenField name="divisionId" value={division}/> :
            <label className={styles.postingSelect}>Business area<NativeSelect id="divisionId" name="divisionId" required value={division} onChange={e => setDivision(e.target.value)}>
              <option value="">Choose a business area</option>{divisions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </NativeSelect></label>}
          <TextField className={styles.full} label="Posting title" isRequired maxLength={200} {...field("title")}/>
          <TextAreaField className={styles.full} label="Description" isRequired minRows={2} maxLength={4000} {...field("description")}/>
          <TextField label="Programme duration" type="number" min={1} step={1} placeholder="Optional" {...field("durationAmount")}/>
          <ChoiceField label="Duration unit" name="durationUnit" value={durationUnit}
            options={durationUnits.map(unit => ({ value: unit, label: unit[0].toUpperCase() + unit.slice(1) }))}
            onValueChange={value => setDurationUnit(value as ProgrammeDuration["unit"])}/>
        </div></section>
        <section aria-label="Roles">
          {roles.map((role, index) => {
            const key = (suffix: string) => role.id + "-" + suffix;
            const savedPlacement = initial?.roles?.find(item => item.id === role.id)?.journeyLevel;
            const followLive = Number(role.placement) === liveLevel(role.id) && savedPlacement === undefined;
            return <fieldset className={styles.postingRole} key={role.id}>
              <legend>{roles.length === 1 ? "Role" : "Role " + (index + 1)}</legend>
              <HiddenField name="jobRoleId" value={role.id}/><HiddenField name="jobResources" value={JSON.stringify(role.resources)}/>
              <HiddenField name="journeyLevel" value={followLive ? "" : role.placement}/>
              <HiddenField name="minimumCompletedLevels" value={role.minimumCompletedLevels}/>
              <div className={styles.fieldGrid}>
                <TextField className={styles.full} id={key("title")} name="jobTitle" label="Job title" isRequired maxLength={200} value={role.title} onValueChange={v => updateRole(role.id, "title", v)}/>
                <TextField id={key("incentive")} name="jobIncentive" label="Incentive per completed task" isRequired maxLength={4000} value={role.incentive} onValueChange={v => updateRole(role.id, "incentive", v)}/>
                <TextField id={key("slots")} name="vacancySlots" label="Vacancy slots" description="Each submitted application takes one slot." isRequired type="number" min={1} max={2147483647} step={1} value={role.slots} onValueChange={v => updateRole(role.id, "slots", v)}/>
                <TextField className={styles.full} id={key("admission-rate")} name="admissionIncentiveINR" label="Incentive per confirmed admission (₹)"
                  description="Credited to the participant’s wallet when an admin confirms an enrolment for a linked programme."
                  placeholder="Optional" inputMode="decimal" maxLength={14} value={role.admissionIncentiveINR ?? ""} onValueChange={v => updateRole(role.id, "admissionIncentiveINR", v)}/>
                <TextField id={key("bonus")} name="jobBonusAmount" label="One-time bonus (₹)" placeholder="Optional" inputMode="decimal" maxLength={14}
                  value={role.bonusAmount ?? ""} onValueChange={v => updateRole(role.id, "bonusAmount", v)}/>
                <TextField id={key("bonus-condition")} name="jobBonusCondition" label="When is the bonus earned?" placeholder="e.g. After five verified admissions" maxLength={1000}
                  value={role.bonusCondition ?? ""} onValueChange={v => updateRole(role.id, "bonusCondition", v)}/>
                <label className={styles.postingSelect}>Where this role appears
                  <NativeSelect id={key("level")} value={role.placement} onChange={e => updateRole(role.id, "placement", e.target.value)}>
                    <option value="0">Missions</option>
                    {levelJobs.map((occupant, i) => {
                      const taken = Boolean(occupant && occupant.split("/")[0] !== code) || roles.some(other => other.id !== role.id && Number(other.placement) === i + 1);
                      return <option key={i} value={i + 1} disabled={taken}>Journey · Level {i + 1}{taken ? " (occupied)" : ""}</option>;
                    })}
                  </NativeSelect>
                </label>
                <label className={styles.postingSelect}>Levels needed to qualify
                  <NativeSelect value={role.minimumCompletedLevels} onChange={e => updateRole(role.id, "minimumCompletedLevels", e.target.value)}>
                    <option value="0">No completed levels required</option>
                    {levels.map(n => <option key={n} value={n}>{n} completed {n === 1 ? "level" : "levels"}</option>)}
                  </NativeSelect>
                </label>
                <div className={styles.full}>
                  <ChoiceField label="Admission programmes" multiple name={"programmes-" + role.id} value={role.programmeIds ?? []}
                    placeholder={programmes.length ? "Choose programmes for this role" : "No active programmes available"}
                    options={[...programmes.map(p => ({ value: p.id, label: p.name })),
                      ...(role.programmeIds ?? []).filter(id => !programmes.some(p => p.id === id)).map(id => ({ value: id, label: "Unavailable programme" }))]}
                    onValueChange={(_, programmeIds) => setRoles(current => current.map(row => row.id === role.id ? { ...row, programmeIds } : row))}/>
                  <small>{automatic ? "These programmes appear in the Admission Tracker when a user meets this role’s profile and Journey level requirements."
                    : "These programmes appear in the Admission Tracker when a user holds this role."}</small>
                </div>
              </div>
              <PostingResourceEditor base={base} division={division} roleId={role.id} resources={role.resources} library={library}
                onChange={update => setRoles(current => current.map(row => row.id === role.id ? { ...row, resources: update(row.resources) } : row))}/>
              {roles.length > 1 && <Button type="button" variant="light" aria-label={`Remove role ${index + 1}`} onPress={() => setRoles(current => current.filter(item => item.id !== role.id))}>Remove role</Button>}
            </fieldset>;
          })}
          <Button type="button" variant="bordered" isDisabled={roles.length >= 40} startContent={<Plus size={16}/>}
            onPress={() => setRoles(current => [...current, { id: crypto.randomUUID(), title: "", placement: "0", incentive: "", slots: "", minimumCompletedLevels: "0", resources: [] }])}>Add another role</Button>
        </section>
        <details className={styles.optionalFields}><summary>Employment details</summary>
          <div className={styles.fieldGrid}>
            {(["engagement", "workArrangement"] as const).map(name => <label key={name} className={styles.postingSelect}>{name === "engagement" ? "Job type" : "Work arrangement"}
              <NativeSelect id={name} name={name} value={values[name]} onChange={e => field(name).onValueChange(e.target.value)}>
                {(name === "engagement" ? types : arrangements).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
              </NativeSelect></label>)}
            <TextField label="Location" placeholder="City or remote region" maxLength={4000} {...field("location")}/>
            <TextField label="Pay" placeholder="Amount or range and pay period" maxLength={4000} {...field("compensation")}/>
            <label className={styles.postingSelect}>Offer process<NativeSelect name="offerMode" value={automatic ? "automatic" : "application"}
              onChange={event => setAutomatic(event.target.value === "automatic")}>
              <option value="automatic" disabled={!allowAutomatic}>Offer automatically when requirements match</option>
              <option value="application">Review applications individually</option>
            </NativeSelect></label>
            {automatic ? <>
              <HiddenField name="eligibility" value={values.eligibility}/>
              <label className={styles.postingSelect}>Education match<NativeSelect name="matchEducation" value={criteria.education ?? ""}
                onChange={event => setCriteria({ ...criteria, education: event.target.value || null })}>
                <option value="">Any education</option>{educationLevels.map(level => <option key={level}>{level}</option>)}
              </NativeSelect></label>
              <label className={styles.postingSelect}>Minimum daily availability<NativeSelect name="matchHours" value={criteria.minimumDailyMinutes / 60}
                onChange={event => setCriteria({ ...criteria, minimumDailyMinutes: Number(event.target.value) * 60 })}>
                <option value="0">Any availability</option>{Array.from({ length: 24 }, (_, i) => (i + 1) / 2).map(hours =>
                  <option key={hours} value={hours}>{hours} {hours === 1 ? "hour" : "hours"}</option>)}
              </NativeSelect></label>
            </> : <TextAreaField className={styles.full} label="Qualifications" minRows={2} maxLength={4000} {...field("eligibility")}/>}
          </div>
        </details>
      </div>
      {draftIssues && issues.length > 0 && fixes(issues)}
    </div>
    {review && <div className={styles.postingReview}>
      <div className={styles.reviewHeader}><h2 ref={reviewHeading} tabIndex={-1}>Review posting</h2>
        <Button type="button" variant="light" startContent={<ArrowLeft size={15}/>} onPress={() => edit("title")}>Edit posting</Button></div>
      <article className={styles.previewCard}><small>{values.companyName || "Company"}{division && " · " + divisions.find(d => d.id === division)?.name}</small>
        <h3>{values.title || "Untitled posting"}</h3>{values.description && <p>{values.description}</p>}
        {Number(values.durationAmount) > 0 && <p>Programme duration · {formatProgrammeDuration({ amount: Number(values.durationAmount), unit: durationUnit })}</p>}
        {roles.map((role, i) => <div className={styles.previewRole} key={role.id}>
          <strong>{role.title || "Role " + (i + 1)}</strong>
          <dl>
            <div><dt>Appears in</dt><dd>{role.placement === "0" ? "Missions" : "Journey · Level " + role.placement}</dd></div>
            <div><dt>Levels needed to qualify</dt><dd>{role.minimumCompletedLevels === "0" ? "None required" : role.minimumCompletedLevels + (role.minimumCompletedLevels === "1" ? " completed level" : " completed levels")}</dd></div>
            {!!role.programmeIds?.length && <div><dt>Admission programmes</dt><dd>{role.programmeIds.map(id => programmes.find(p => p.id === id)?.name ?? "Unavailable programme").join(", ")}</dd></div>}
            <div><dt>Vacancies</dt><dd>{role.slots || "To be set"}</dd></div>
            {role.admissionIncentiveINR && <div><dt>Per confirmed admission</dt><dd>₹{role.admissionIncentiveINR}</dd></div>}
            <div><dt>Incentive per completed task</dt><dd>{role.incentive || "To be set"}</dd></div>
            {role.bonusAmount && <div><dt>One-time bonus</dt><dd>{formatJobBonus({ amountINR: role.bonusAmount, condition: role.bonusCondition ?? "" })}</dd></div>}
          </dl>
          {role.resources.length > 0 && <small>{role.resources.length} linked {role.resources.length === 1 ? "resource" : "resources"}</small>}
        </div>)}
        <p>{Array.from(new Set([types.find(([v]) => v === values.engagement && v !== "NOT_CONFIRMED")?.[1], arrangements.find(([v]) => v === values.workArrangement && v !== "PENDING")?.[1], values.location.trim()].filter(Boolean))).join(" · ")}</p>
        <p>{automatic ? "Automatic offers · participants accept to join" : "Applications reviewed individually"}</p>
        {values.compensation && <p>Pay · {values.compensation}</p>}{values.eligibility && <p>Qualifications · {values.eligibility}</p>}
      </article>
      {issues.length > 0 && fixes(issues)}
      {!canPublish && division && <Feedback>Publishing requires job publishing access and, for automatic offers, permission to issue offers. You can save the draft.</Feedback>}
    </div>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    <div className={styles.postingActions}>
      <SubmitButton formNoValidate name="intent" value="draft" variant="bordered" className={styles.secondary} pending={pending} startContent={<Save size={16}/>}>Save draft</SubmitButton>
      {review ? canPublish && <SubmitButton formNoValidate name="intent" value="publish" color="primary" className="button" pending={pending} isDisabled={issues.length > 0} startContent={<Send size={16}/>}>Publish job</SubmitButton> :
        <Button type="button" color="primary" className="button" isDisabled={pending} onPress={openReview} endContent={<ArrowRight size={16}/>}>Review posting</Button>}
    </div>
  </Form></div>;
}
