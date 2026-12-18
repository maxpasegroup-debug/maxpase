import { BadgeCheck, CalendarDays, Trophy } from "lucide-react";
import { AdmissionDecision, MilestoneForm } from "@client/app/app/nicejobs/level-workflow-forms";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { DiscoveryFilters } from "./discovery-layout";
import type { AdminJobScope } from "@server/services/nicejobs/advisor-training";
import { levelAdmissions } from "@server/services/nicejobs/level-admissions";
import { formatOverviewMoney as money } from "@server/services/nicejobs/overview-progress";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import s from "@client/app/app/nicejobs/level-workflow.module.css";

export async function LevelAdmissionQueue({ userId, scope, after, href, filter, search = "" }: {
  userId: string; scope: AdminJobScope; after?: string; href: string; filter?: string; search?: string;
}) {
  const term = search.trim().slice(0, 120);
  const { data, status } = await dashboardRead(() => levelAdmissions.reviewQueue(userId, scope, after, filter, term));
  if (!data) return status === "UNAUTHORIZED" ? <Feedback>Admission verification requires owner access.</Feedback> : <Feedback>Job admissions are temporarily unavailable.</Feedback>;
  const [base, query] = href.split("?");
  const { view, ...fields } = Object.fromEntries(new URLSearchParams(query));
  const link = (admissionStatus: string, admissionAfter?: string) => href + "&" + new URLSearchParams({
    admissionStatus, ...(term && { admissionSearch: term }), ...(admissionAfter && { admissionAfter }),
  }) + "#job-admissions";
  return <section className={s.panel} id="job-admissions">
    <div className={s.split}><h2 className={s.heading}><BadgeCheck size={20}/>Admission verification</h2>
      <span className={s.badge}>{data.count} {data.count === 1 ? "result" : "results"}</span>
    </div>
    <nav className={s.tabs} aria-label="Admission status">{[["REQUESTED", "Pending"], ["VERIFIED", "Verified"], ["RETURNED", "Returned"]].map(([key, label]) =>
      <Link key={key} href={link(key)} aria-current={data.admissionStatus === key ? "page" : undefined}>{label}</Link>)}</nav>
    <DiscoveryFilters base={base} view={view} key={term} label="Student, phone, advisor or reference" search={term} searchName="admissionSearch"
      fields={{ ...fields, admissionStatus: data.admissionStatus }} clearHref={term ? href + "&admissionStatus=" + data.admissionStatus : undefined}/>
    {data.verifiedAmount != null && <div className={s.receipt}>
      <BadgeCheck size={18} aria-hidden/>Incentives earned{term ? " for matching admissions" : ""} <strong>{money(data.verifiedAmount)}</strong>
    </div>}
    {!data.rows.length && <p className={s.muted}>{after ? "No more admissions." : term || data.admissionStatus !== "REQUESTED" ? "No matching admissions." : "No admissions awaiting verification for this job."}</p>}
    {data.rows.map(row => <NativeDisclosure key={row.id} title={row.name + " · " + row.person.displayName}>
      <div className={s.row}>
        <p>{row.phone} · Submitted by {row.person.displayName} · {row.submittedAt?.toLocaleDateString("en-IN")}</p>
        {row.admissionStatus === "REQUESTED" ? <>
          <strong>{row.incentivePaise === null ? "No admission incentive configured" : money(row.incentivePaise) + " on verification"}</strong>
          <p>Check the student and reference against the enrolment record before verifying. A verified admission counts towards job targets and earnings.</p>
          <AdmissionDecision jobKey={scope.jobKey} id={row.id} revision={row.revision}/>
        </> : <>
          <strong>{row.admissionStatus === "VERIFIED" ? "Verified · " + row.admissionRef : "Returned for correction"} · {row.reviewedAt?.toLocaleDateString("en-IN")}</strong>
          {row.admissionStatus === "VERIFIED" && row.incentivePaise != null && <p>Incentive earned · {money(row.incentivePaise)}</p>}
          {row.reviewNote && <p>{row.reviewNote}</p>}
        </>}
      </div>
    </NativeDisclosure>)}
    <div className={s.actions}>
      {after && <Link href={link(data.admissionStatus)}>First page</Link>}
      {data.next && <Link href={link(data.admissionStatus, data.next)}>Next admissions →</Link>}
    </div>
  </section>;
}

export async function JobBonuses({ userId, scope, title, published }: {
  userId: string; scope: AdminJobScope; title: string; published: boolean;
}) {
  const { data } = await dashboardRead(() => levelAdmissions.milestones(userId, scope));
  if (!data) return <Feedback>Bonus milestones could not be loaded.</Feedback>;
  return <section className={s.panel} id="job-bonuses">
    <h2 className={s.heading}><Trophy size={20}/>Bonus milestones</h2>
    {data.length ? <div className={s.grid}>{data.map(rule => <div className={s.row} key={rule.id}>
      <div className={s.split}><strong className={s.amount}>{money(rule.amountPaise)}</strong>
        <span className={s.badge}>{rule.active ? "Active" : "Inactive"}</span></div>
      <div className={s.heading}><CalendarDays size={16}/>{rule.admissions} verified {rule.admissions === 1 ? "admission" : "admissions"} in {rule.days} {rule.days === 1 ? "day" : "days"}</div>
      <small className={s.muted}>{rule.awardsCount} {rule.awardsCount === 1 ? "award" : "awards"} · {money(rule.awardedAmount)} awarded</small>
    </div>)}</div> : <p className={s.muted}>No bonus milestones for this job yet.</p>}
    {published ? <div className={s.row}>
      <h3>New milestone for {title}</h3>
      <MilestoneForm key={scope.jobKey} jobKey={scope.jobKey}/>
    </div> : <Feedback>Resume publication to add bonus milestones.</Feedback>}
  </section>;
}

type Summary = Awaited<ReturnType<typeof levelAdmissions.earnings>>;
export function JobIncentives({ data, base, timezone, remainingGoal }: { data: Summary; base: string; timezone: string; remainingGoal?: bigint | null }) {
  if (!data.jobs.length) return null;
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" });
  return <section className={s.panel} id="job-incentives">
    <div className={s.split}><h2 className={s.heading}><BadgeCheck size={20}/>Earnings by job</h2><strong className={s.amount}>{money(data.amount)}</strong></div>
    <p className={s.muted}>Incentives and bonuses for the selected month. Each admission earns the rate recorded when it was submitted.</p>
    <div className={s.grid}>{data.jobs.map(job => {
      const needed = remainingGoal && remainingGoal > 0n && job.rate ? (remainingGoal + job.rate - 1n) / job.rate : null;
      return <article className={s.row} key={job.jobKey}>
      <div className={s.split}><h3>{job.title}</h3><strong>{money(job.incentives + job.bonus)}</strong></div>
      <small>{job.count} verified in this period{job.pending != null && " · " + job.pending + " awaiting verification now"}</small>
      <div className={s.split}><span>Admission incentives</span><strong>{money(job.incentives)}</strong></div>
      <div className={s.split}><span>Bonuses awarded</span><strong>{money(job.bonus)}</strong></div>
      {job.incentive && <small>{job.incentive}</small>}
      {needed && <div className={s.goalHint}><strong>{needed.toLocaleString("en-IN")} more verified {needed === 1n ? "admission" : "admissions"}</strong>
        <small>To cover your remaining monthly goal at {money(job.rate!)} per admission from this job.</small></div>}
      {job.milestones.length > 0 && <h3 className={s.heading}><Trophy size={18}/>Bonus milestones</h3>}
      {job.milestones.map(rule => <div key={rule.id} className={s.stack}>
        <div className={s.split}><strong>{money(rule.award?.amountPaise ?? rule.amount)}</strong>
          <span className={s.badge}>{rule.award ? "Awarded" : !rule.started ? "Not started" : rule.eligible ? "Eligible" : rule.expired ? "Window closed" : "In progress"}</span></div>
        <small>{rule.count} of {rule.target} {rule.target === 1 ? "admission" : "admissions"} · {rule.days} {rule.days === 1 ? "day" : "days"}</small>
        <progress aria-label={rule.days + "-day bonus target"} value={Math.min(rule.count, rule.target)} max={rule.target}/>
        <div className={s.heading}><CalendarDays size={15}/><small>{rule.award ? "Awarded " + date.format(rule.award.awardedAt) : !rule.started ? "Starts with your first lead" : (rule.expired ? "Closed " : "Submit by ") + date.format(rule.end)}</small></div>
      </div>)}
      {job.accessible && <Link href={base + "?" + new URLSearchParams({ view: "level-details", tool: "level-leads", job: job.jobKey })}>View leads →</Link>}
    </article>})}</div>
  </section>;
}
