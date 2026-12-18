import { RequestAdmission } from "@client/app/app/nicejobs/level-workflow-forms";
import flow from "@client/app/app/nicejobs/level-workflow.module.css";
import { CalendarClock, CircleCheck, Clock3, MessageCircle, Phone, Plus, TrendingUp, UsersRound } from "lucide-react";
import { LevelLeadForm } from "@client/app/app/nicejobs/level-lead-form";
import { Anchor, Link } from "@client/components/ui/navigation";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { levelLeads } from "@server/services/nicejobs/level-leads";
import { formatOverviewMoney } from "@server/services/nicejobs/overview-progress";
import { localDay } from "@server/services/nicejobs/employee";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import { DiscoveryFilters, DiscoveryPage } from "./discovery-layout";
import type { OverviewPageProps } from "./overview-types";
import ui from "@client/app/app/nicejobs/overview.module.css";
import s from "@client/app/app/nicejobs/job-levels.module.css";

const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

export async function JobLeads({ userId, base, query, level, context }: OverviewPageProps & { level: ParticipantLevel }) {
  const job = level.jobKey!;
  const filter = typeof query.filter === "string" && ["follow-up", "due", "pending", "corrections", "admissions"].includes(query.filter) ? query.filter : "";
  const fields = { job, tool: "level-leads", filter };
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 120) : "";
  const after = typeof query.after === "string" ? query.after.slice(0, 120) : undefined;
  const href = (params: Record<string,string> = {}) => base + "?" + new URLSearchParams({ view: "level-details", ...fields, ...params });
  const selected = typeof query.leadId === "string" ? query.leadId : undefined;
  const { data, status } = await dashboardRead(() => selected ? levelLeads.list(userId, job, "", undefined, undefined, selected)
    : filter ? levelLeads.list(userId, job, search, after, filter) : levelLeads.list(userId, job, search, after));
  return <DiscoveryPage title="My Leads" context={level.name + " · Track enquiries and plan your next follow-up."}>
    {level.assignment && <div className={s.jobTabs}><Link href={base + "?" + new URLSearchParams({ view: "admission-tracker", opportunity: level.assignment.id })}>
      Assigned enquiries and admissions</Link></div>}
    {!data ? <Feedback>{status === "UNAUTHORIZED" ? "This level is unavailable." : "Your leads could not be loaded."} <Link href={href()}>Try again</Link></Feedback> : <>
      <div className={flow.metrics}>
        {([{ label: "Total leads", value: data.total ?? data.count, Icon: UsersRound, filter: "" },
          { label: "Follow-ups due", value: data.due, Icon: CalendarClock, filter: "due" }, { label: "In review", value: data.pending, Icon: Clock3, filter: "pending" },
          { label: "Verified admissions", value: data.verified, Icon: CircleCheck, filter: "admissions" }])
          .map(({ label, value, Icon, filter: target }) => <Link href={href({filter: target})} className={flow.metric} key={label}><Icon size={19} aria-hidden/>{label}<strong>{value ?? 0}</strong></Link>)}
        <div className={flow.metric}><TrendingUp size={19} aria-hidden/>Conversion<strong>{data.conversion ?? 0}%</strong><small>Verified admissions / total leads</small></div>
      </div>
      <section className={ui.card}>
        <NativeDisclosure title={<span className={s.leadHeader}><Plus size={17} aria-hidden/>Add lead</span>} defaultOpen={!search && !selected && !data.total && !data.count}>
          <LevelLeadForm jobKey={job}/>
        </NativeDisclosure>
      </section>
      <section className={ui.card}>
        <nav className={flow.tabs} aria-label="Filter leads">
          {([["", "All leads", data.total], ["due", "Due now", data.due], ["follow-up", "All follow-ups", data.followUps],
            ["pending", "In review", data.pending], ["corrections", "Needs correction", data.corrections], ["admissions", "Admissions", data.verified]] as const)
            .map(([key, label, count]) => <Link key={key} href={href({ filter: key, search })} aria-current={!selected && filter === key ? "page" : undefined}>
              {label}{!search && <span>{count}</span>}</Link>)}
        </nav>
        {selected && <p>Selected lead · <Link href={href({ filter: "" })}>Show all leads</Link></p>}
        <small className={flow.muted}>{data.count} {data.count === 1 ? "result" : "results"}{(filter === "follow-up" || filter === "due") && " · Earliest follow-up first"}</small>
        <DiscoveryFilters key={job + search} base={base} view="level-details" fields={fields} label="Search by name or phone" search={search} clearHref={search ? href() : undefined}/>
        {data.rows.map(row => <article key={row.id} className={flow.lead}>
          <div className={s.leadRow}>
            <div><strong>{row.name}</strong><small>{row.phone}{row.source === "REFERRAL" && " · Referral"}</small></div>
            <div><span className={flow.badge} data-state={row.admissionStatus}>{row.admissionStatus === "VERIFIED" ? "Verified admission" : row.admissionStatus === "REQUESTED" ? "Awaiting verification" :
              row.admissionStatus === "RETURNED" ? "Correction needed" : row.stage}</span>{row.followUp && <small>
                {row.followUp < data.today ? "Overdue · " : +row.followUp === +data.today ? "Due today · " : "Follow up on "}{date.format(row.followUp)}</small>}</div>
            <div className={s.jobTabs}>
              <Anchor href={"tel:" + row.phone}><Phone size={15} aria-hidden/>Call</Anchor>
              <Anchor href={"https://wa.me/" + row.phone.slice(1)} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} aria-hidden/>WhatsApp</Anchor>
            </div>
          </div>
          {row.admissionStatus === "VERIFIED" && <div className={flow.receipt}>
            <CircleCheck size={17} aria-hidden/><span>{row.admissionRef}{row.incentivePaise != null && " · " + formatOverviewMoney(row.incentivePaise) + " earned"}</span>
            <Link href={base + "?view=earnings-overview" + (row.reviewedAt ? "&month=" + localDay(row.reviewedAt, context.account.planTimezone).slice(0, 7) : "") + "#job-incentives"}>My Earnings</Link>
          </div>}
          {row.reviewNote && <p className={flow.muted}>Admin feedback · {row.reviewNote}</p>}
          {row.admissionStatus !== "VERIFIED" && row.admissionStatus !== "REQUESTED" && <div className={flow.actions}>
          <NativeDisclosure title="Update lead and follow-up">
            <LevelLeadForm key={row.revision} jobKey={job} lead={{ id: row.id, revision: row.revision, name: row.name, phone: row.phone,
              stage: row.stage, notes: row.notes, followUp: row.followUp?.toISOString().slice(0, 10) ?? "" }}/>
          </NativeDisclosure>
          <NativeDisclosure title="Report admission"><RequestAdmission id={row.id} jobKey={job} revision={row.revision}/></NativeDisclosure>
          </div>}
        </article>)}
        {!data.rows.length && <p>{selected ? "This lead is unavailable." : filter || search ? "No leads match this filter." : after ? "No more leads." : "Add your first lead above to start tracking follow-ups."}</p>}
        <div className={s.jobTabs}>
          {after && <Link href={href({ search })}>First page</Link>}
          {data.next && <Link href={href({ search, after: data.next })}>More leads</Link>}
        </div>
      </section>
    </>}
  </DiscoveryPage>;
}
