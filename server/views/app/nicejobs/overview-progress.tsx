import { JobIncentives } from "./level-admissions";
import { levelAdmissions } from "@server/services/nicejobs/level-admissions";
import { ConfirmedAdmissionEarnings } from "./confirmed-admission-earnings";
import { ProgrammeParticipants } from "./tracker-participants";
import { PlanningHeading, TargetSummary } from "./planning-summary";
import planning from "@client/app/app/nicejobs/participant-planning.module.css";
import { AdmissionCalculator } from "@client/app/app/nicejobs/admission-calculator";
import { MonthlyTargetForm } from "@client/app/app/nicejobs/monthly-target-form";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Disclosure } from "@client/components/ui/disclosure";
import { EarningsSummary } from "./earnings-summary";
import { EarningsCard, EarningsNavigation, EarningsHeading, EarningsLinks } from "./earnings-overview";
import earningsStyles from "@client/app/app/nicejobs/earnings-overview.module.css";
import { targetForCycle, planCalendarMonth, followingCalendarMonth } from "@server/services/nicejobs/monthly-target-history";
import { formatMinor } from "@server/services/nicejobs/money";
import { redirect } from "next/navigation";
import { participantSignupBase, personalPlanSteps } from "@server/services/nicejobs/journey-profile";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import { admissionEstimate } from "@server/services/nicejobs/initial-earning-plan";
import { randomUUID } from "node:crypto";
import { LeadCommand } from "@client/app/app/nicejobs/lead-form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { ArrowRight, BookOpenCheck, BriefcaseBusiness, CalendarCheck2, CheckCheck, ChevronRight, CircleCheck, FileCheck2, Flag, Phone, Plus, Target, Users } from "lucide-react";
import { Feedback } from "@client/components/ui/feedback";
import { LinkButton } from "@client/components/ui/link-button";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Button, Card, Chip } from "@client/components/ui/primitives";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { OverviewMonthPicker } from "@client/app/app/nicejobs/overview-progress-month";
import ui from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/overview-progress.module.css";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { linkUrl, referralService } from "@server/services/nicejobs/referrals";
import { applicationService } from "@server/services/nicejobs/applications";
import { currentEarningsMonth, formatOverviewMoney, readAdmissionTracker, readOwnedAdmission, readMonthlyActivity, readMonthlyEarnings, readWorkerTerms, readParticipantIncentives, type TrackerTab } from "@server/services/nicejobs/overview-progress";
import type { OverviewPageProps } from "./overview-types";
import { PbaAdvisorIntake } from "./pba-demo";

function pageLink(base: string, view: string, values: Record<string, string> = {}) {
  return base + "?" + new URLSearchParams({ view, ...values });
}

const tabs = { all: "My Leads", active: "In Progress", completed: "Completed" } as const;
export function AdmissionFilters({ base, tab, counts, filters={} }: { base: string; tab: TrackerTab; filters?:Record<string,string>; counts?: Record<TrackerTab, number> }) {
  return <nav className={styles.tabs} aria-label="Filter admission leads">
    {(Object.keys(tabs) as TrackerTab[]).map(key => <Link key={key} href={pageLink(base, "admission-tracker", { ...filters,filter: key })}
      className={styles.tab} aria-current={tab === key ? "page" : undefined}>{tabs[key]}{counts && <span>{counts[key]}</span>}</Link>)}
  </nav>;
}

async function AdmissionTracker({ base, worker, userId, query, realm, context }: OverviewPageProps) {
  const tab: TrackerTab = query.filter === "active" || query.filter === "completed" ? query.filter : "all";
  const cursor = typeof query.cursor === "string" && query.cursor.length <= 120 ? query.cursor : undefined;
  const str=(key:string)=>typeof query[key]==="string"?String(query[key]).trim().slice(0,120):"";
  const filters=Object.fromEntries(["search","stage","opportunity","reviewAfter"].map(key=>[key,str(key)]).filter(([,value])=>value));
  const registerParams: Record<string, string> = {};
  for (const key of ["programmeId", "participantAfter"]) {
    const value = str(key);
    if (value) registerParams[key] = value;
  }
  const scoped = query.tool === "level-leads" && typeof query.job === "string";
  const jobFields: Record<string,string> = scoped ? { job:String(query.job), tool:"level-leads" } : {};
  const leadFilters = { ...filters, ...registerParams, ...jobFields };
  const listParams = { ...leadFilters, filter: tab, ...(cursor ? {cursor} : {}) };
  if (str("admissionId") || str("admission")) {
    const result = await dashboardRead(() => readOwnedAdmission(userId,str("opportunity"),str("admissionId") || str("admission")));
    const row = result.data;
    return <section className={ui.page}><Link href={pageLink(base,"admission-tracker",listParams)}>Back to admissions</Link>
      <h1 className={ui.heading}>Admission verification</h1>{row ? <article className={ui.card}><h2>{row.externalAdmissionId}</h2>
        <p>{row.title}</p><p>Application reference · {row.externalApplicationId ?? "Awaiting CRM reference"}</p>
        <p>Submitted {row.recordedAt.toISOString().slice(0,10)} · {row.status.replaceAll("_"," ").toLowerCase()}</p>
        {row.verifiedAt && <p>Decision recorded {row.verifiedAt.toISOString().slice(0,10)}</p>}
        <p>{row.verifiedEligible ? "The independent verification and qualifying payment requirements are met." : row.status === "VERIFIED" ? "The admission is verified. The published qualifying-payment requirement has not been met or the admission was cancelled." : "Only independently verified, eligible admissions count toward performance."}</p>
        <Link href={pageLink(base,"earnings-overview")}>View posted earnings</Link></article> : <Feedback>This admission could not be opened for this assignment.</Feedback>}</section>;
  }
  const participants = <ProgrammeParticipants base={base} realm={realm} userId={userId} programmeId={str("programmeId")}
    after={str("participantAfter")} editId={str("editParticipant")} adding={query.participantForm === "new"}
    saved={str("savedAdmission")} leadParams={{ ...filters, ...(tab !== "all" && { filter: tab }), ...(cursor && { cursor }) }}/>;
  if (str("editParticipant") || query.participantForm === "new") return <div className={ui.page}>{participants}</div>;
  const result = await dashboardRead(() => readAdmissionTracker(userId, tab, cursor, filters));
  const tracker = result?.data;
  const referral = tracker && !tracker.intake.length && !tracker.canCreate ? await dashboardRead(() => referralService.own(userId,tracker.assignmentId)) : null;
  const unavailable = result?.status === "UNAVAILABLE" || context.navigation.status === "UNAVAILABLE";
  const filtered = Boolean(filters.search || filters.stage);
  const clearHref = pageLink(base, "admission-tracker", { ...registerParams, ...jobFields, filter: tab, ...(tracker ? { opportunity: tracker.assignmentId } : {}) });
  const emptyTitle = filtered ? "No matching leads" : tab === "all" ? "No assigned leads yet" : tab === "completed" ? "No completed leads" : "No leads in progress";
  const emptyNote = unavailable ? "Your leads could not be loaded. Try opening the tracker again."
    : !tracker ? worker ? "Your assignment needs lead access to open this tracker." : "Your assigned leads will appear here when your work assignment is active."
    : filtered ? "Try a different learner name or workflow stage." : tab === "all" ? "New enquiries assigned to you will appear here." : "Check My Leads to see the rest of your queue.";
  return <div className={ui.page}>
    {scoped ? <h1 className={ui.heading}>My Leads</h1> : participants}
    {(scoped || tracker || worker || unavailable) && <Card as="section" shadow="none" className={ui.card} aria-label="Admission leads">
      <div className={styles.pageHeader}><h2>Assigned enquiries</h2>
      {tracker && <nav className={ui.actions} aria-label="Admission actions">
      {tracker.intake.length > 0 && <Link href="#add-enquiry">Add enquiry</Link>}
      <Link href="#admission-reviews">Admission reviews</Link>
      </nav>}</div>
      {tracker && <AdmissionFilters base={base} tab={tab} counts={tracker.counts} filters={leadFilters}/>}
      {tracker && <NativeDisclosure title="Filter enquiries" defaultOpen={filtered}><Form action={base} method="get" className="nj-filters" key={JSON.stringify([filters.search, filters.stage, tracker.assignmentId])}><HiddenField name="view" value="admission-tracker"/><HiddenField name="filter" value={tab}/>
        {Object.entries({ ...registerParams, ...jobFields }).map(([name, value]) => <HiddenField key={name} name={name} value={value}/>)}
        <TextField type="search" name="search" label="Find learner name or reference" defaultValue={filters.search} maxLength={120}/>
        <TextField name="stage" label="Workflow stage" defaultValue={filters.stage} maxLength={120}/>
        {scoped ? <HiddenField name="opportunity" value={tracker.assignmentId}/> : <ChoiceField name="opportunity" label="Opportunity" defaultValue={tracker.assignmentId} options={tracker.assignments.map(a=>({value:a.id,label:a.title}))}/>}
        <Button type="submit">Search</Button>{filtered && <Link href={clearHref}>Clear filters</Link>}
        <Link href={pageLink(base,"admission-tracker",{...leadFilters,filter:tab})}>Refresh</Link></Form></NativeDisclosure>}
      {tracker?.rows.length ? <ul className={styles.leads}>{tracker.rows.map(lead => {
        const state = lead.workflowInstance?.currentState;
        const label = state?.key.toLowerCase().replaceAll("_", " ").replaceAll("-", " ") ?? "Awaiting update";
        const href = pageLink(base, "lead-detail", { ...listParams, fromTracker: "1", leadId: lead.id });
        return <li key={lead.id}><span className={ui.icon}>{state?.terminal ? <FileCheck2 size={20} /> : <CalendarCheck2 size={20} />}</span>
          <div><Link href={href} className={styles.leadName}>{lead.name}</Link><p className={ui.muted}>{tracker.role}</p>
            <Chip size="sm" variant="flat" className={styles.status}>{label}</Chip></div>
          <LinkButton isIconOnly variant="light" className={styles.contact} href={href} aria-label={`Contact details for ${lead.name}`}><Phone size={17} /></LinkButton>
        </li>;
      })}</ul> : tracker ? <div className={styles.empty}><span className={styles.emptyIcon}><Users size={29} /></span>
        <h3>{emptyTitle}</h3><p>{emptyNote}</p></div> : <p className={ui.muted}>{emptyNote}</p>}
      {unavailable && <Anchor href={pageLink(base,"admission-tracker",listParams)}>Try again</Anchor>}
      {tracker?.next && <Link href={pageLink(base, "admission-tracker", { ...leadFilters, filter: tab, cursor: tracker.next })}>More leads <ChevronRight size={15}/></Link>}
      {tracker && <div className={styles.trackerActions}>
        {tracker?.intake.length ? <section id="add-enquiry"><h2>Add enquiry</h2><LeadCommand realm={realm} command={{operation:"CREATE_OWN",assignmentId:tracker.assignmentId,idempotencyKey:randomUUID()}} label="Save new enquiry" fields={[
          {name:"policyId",label:"Enquiry workflow",type:"select",choices:tracker.intake,required:true,value:tracker.intake[0].id},{name:"name",label:"Learner name",required:true},
          {name:"phone",label:"Agreed contact number with country code",required:true},{name:"notes",label:"Learner’s question and agreed next step",type:"textarea",required:true},
          {name:"consent",label:"The learner agreed to follow-up",type:"checkbox",required:true}
        ]}/></section> : tracker?.canCreate ? <LinkButton className={ui.secondary} href={pageLink(base, "lead-pool", { divisionId: tracker.divisionId })} startContent={<Plus size={16} />}>Add New Enquiry</LinkButton>
          : referral?.data?.available && referral.data.link ? <Anchor className={ui.secondary} href={linkUrl(referral.data.link.destination, referral.data.link.token)} target="_blank"><Plus size={16} /> Add New Enquiry</Anchor>
          : referral?.data?.available ? <JobForm realm={realm} operation="referral-link" id={tracker?.assignmentId} label="Create my enquiry link" />
          : <><Button isDisabled variant="bordered" className={ui.secondary} startContent={<Plus size={16} />}>Add New Enquiry</Button>
            {tracker && <span className={ui.muted}>{referral?.status === "UNAVAILABLE" ? "Your enquiry link could not be loaded." : "Your manager can enable an approved enquiry link."}</span>}</>}
        {!worker && <Link href={pageLink(base, "opportunity-details")}>View opportunity <ArrowRight size={15}/></Link>}
      </div>}
      {tracker && <section id="admission-reviews"><h2>Applications and admission reviews</h2>
        {tracker.admissions.length?<ul>{tracker.admissions.map(a=><li key={a.id}><strong>{a.externalAdmissionId}</strong> <Link href={pageLink(base,"admission-tracker",{...listParams,opportunity:tracker.assignmentId,admissionId:a.id})}>View verification</Link>{a.externalApplicationId && " · Application "+a.externalApplicationId}
          <p>{a.status.replaceAll("_"," ").toLowerCase()} · {a.verifiedAt ? "Reviewed "+a.verifiedAt.toISOString().slice(0,10) : "Submitted "+a.recordedAt.toISOString().slice(0,10)}</p></li>)}</ul>:<p>No admission reviews attributed to this assignment.</p>}
        {tracker.hasMoreAdmissions && <Link href={pageLink(base,"admission-tracker",{...listParams,opportunity:tracker.assignmentId,reviewAfter:tracker.admissions[tracker.admissions.length-1].id})}>Older admission reviews</Link>}</section>}
    </Card>}
    {realm === "jobs" && !scoped && <PbaAdvisorIntake open={query.pbaEntry === "manual"} receipt={query.pbaSaved}/>}
  </div>;
}

const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthLabel = (month: string) => monthName.format(new Date(month + "-01T12:00:00Z"));

async function IncentiveTerms({ base, userId, worker, month }: OverviewPageProps & {month:string}) {
  const rates = worker ? await dashboardRead(()=>readParticipantIncentives(userId,month)) : null;
  const result = await dashboardRead(async () => {
    if (worker) {
      const terms = await readWorkerTerms(userId);
      return terms.map(term=>({ title: term.role, text: term.text ?? (term.applicable ? "Your opportunity’s published incentive terms will appear here." : "This opportunity has no incentive plan."), href: pageLink(base, "opportunity-details",{versionId:term.versionId}) }));
    }
    const list = await applicationService.opportunities(userId, { limit: 3 });
    return list.records.map(record => ({ title: record.title, text: record.disclosure?.incentives, href: pageLink(base, "opportunity-details", { versionId: record.id }) }));
  });
  return <section className={earningsStyles.panel} aria-labelledby="incentive-policy">
    <h2 id="incentive-policy">Job incentives</h2>
    {result.data?.length ? <ul className={earningsStyles.rows}>{result.data.map(plan => <li key={plan.href}>
      <Link href={plan.href}>
        <span className={earningsStyles.jobIcon}><BriefcaseBusiness size={18} aria-hidden="true"/></span>
        <span><strong>{plan.title}</strong><small>{plan.text === "Not applicable" ? "No incentive listed" : plan.text || "View the published incentive terms."}</small></span>
        <ChevronRight size={16} aria-hidden="true"/>
      </Link>
    </li>)}</ul> : <p>{result.status === "UNAVAILABLE" ? "The published terms could not be loaded." :
      result.status === "UNAUTHORIZED" ? "Incentive terms are unavailable for this account." : "No job incentive terms are available."}</p>}
    {rates?.data?.map(p=><Disclosure key={p.id} title={p.name+" · v"+p.number}><p>{p.job} · effective {p.effectiveAt.toISOString().slice(0,10)}</p>
      {p.rule.type==="MONTHLY_CUMULATIVE" ? <><p>{p.rule.timezone} · {p.rule.sharedJobVersionIds.length ? "Shared across the explicitly published opportunities" : "This opportunity only"}</p>
      <AdmissionCalculator totals={["0",...p.rule.totalsMinor].map(n=>formatMinor(n,p.currency))}/>
      <table><thead><tr><th>Verified admissions</th><th>Cumulative total</th></tr></thead><tbody>{p.rule.totalsMinor.map((n,i)=><tr key={i}><td>{i+1}</td><td>{formatMinor(n,p.currency)}</td></tr>)}</tbody></table>
      <p>Admissions beyond {p.rule.totalsMinor.length} require another published rate.</p></> : <p>{p.rule.type.replaceAll("_"," ").toLowerCase()} · {p.currency}</p>}</Disclosure>)}
    {rates?.status==="UNAVAILABLE" && <Feedback tone="warning">The published earning policy could not be loaded.</Feedback>}
  </section>;
}

function recordedEarningsFacts(earnings: bigint | null, admissions: number | null, remaining: bigint | null, includesJobs: boolean) {
  return [
    ...(earnings === null ? [] : [{ label: includesJobs ? "Monthly earnings" : "Posted earnings", value: formatOverviewMoney(earnings) }]),
    ...(admissions === null ? [] : [{ label: "Verified admissions", value: admissions }]),
    ...(remaining === null ? [] : [{ label: "Remaining to target", value: formatOverviewMoney(remaining) }])
  ];
}

async function monthlyIncome({ context, realm, userId }: OverviewPageProps, month: string) {
  const [wallet, jobEarnings] = await Promise.all([
    context.navigation.data?.canReadOwnWallet ? dashboardRead(() => readMonthlyEarnings(userId, month)) : null,
    realm === "jobs" ? dashboardRead(() => levelAdmissions.earnings(userId, month)) : null,
  ]);
  const income = jobEarnings?.data;
  const hasLevelEarnings = !!income?.jobs.length;
  const failed = wallet?.status === "UNAVAILABLE" || context.navigation.status === "UNAVAILABLE" || jobEarnings?.status === "UNAVAILABLE";
  const value = failed ? null : hasLevelEarnings ? (wallet?.data?.earnedMinor ?? 0n) + income.amount : wallet?.data?.earnedMinor ?? null;
  const admissions = failed ? null : hasLevelEarnings ? (wallet?.data?.admissions ?? 0) + income.admissions : wallet?.data?.admissions ?? null;
  return { wallet, income, hasLevelEarnings, failed, value, admissions };
}

export async function OverviewProgress(props: OverviewPageProps) {
  if (props.view === "admission-tracker") return <AdmissionTracker {...props}/>;
  const { base, context, view, userId, query, worker } = props;
  const current = currentEarningsMonth(context.account.planTimezone);
  const requested = typeof query.month === "string" ? query.month : "";
  const month = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(requested) && requested <= current ? requested : current;
  const review = view === "monthly-review";
  const nextMonth = followingCalendarMonth(current);
  const { wallet: earnings, income, hasLevelEarnings, failed, value, admissions } = await monthlyIncome(props, month);
  const activity = review && worker ? await dashboardRead(() => readMonthlyActivity(userId, month)) : null;
  const storedTarget=month===current ? context.account.target : targetForCycle(context.account.targetCycles??[],month);
  const target=storedTarget ? BigInt(storedTarget)*100n : null;
  const difference = value !== null && target !== null ? target - value : null;
  const remaining = difference !== null && difference < 0n ? 0n : difference;
  const percent = value !== null && target !== null ? Math.max(0, Math.min(100, Number(value * 100n / target))) : null;
  const goal = target !== null ? formatOverviewMoney(target) : month===current ? "Set a goal" : "No recorded target";
  const plan = context.account.journey.plan;
  const activityData = activity?.data;
  const picker = <OverviewMonthPicker base={base} view={view} current={current} selected={month} label={monthLabel(month)}/>;
  const retryHref = pageLink(base, view, { month });
  if (!review) {
    const source = hasLevelEarnings ? "Includes verified job incentives, awarded bonuses and posted wallet activity for this month."
      : value !== null ? "Includes posted INR credits and corrections for the selected month."
      : failed ? "Try loading this month’s earnings again."
      : earnings?.status === "AVAILABLE" ? "No INR wallet was open for this reporting month."
      : "Posted earnings appear here once you have access to an INR wallet.";
    return <div className={earningsStyles.page}>
      <EarningsHeading base={props.realm === "jobs" ? base : undefined} timezone={context.account.planTimezone} picker={picker}/>
      {failed && <Feedback tone="warning">Financial records could not be loaded. <Anchor href={retryHref}>Retry earnings</Anchor></Feedback>}
      <EarningsCard jobEarnings={hasLevelEarnings} base={base} goal={target} currentMonth={month === current} percent={percent} value={value}
        admissions={admissions} remaining={remaining} source={source} emptyLabel={failed ? "Unavailable" : earnings?.status === "AVAILABLE" ? "No wallet this month" : "Not available"}/>
      {income && <JobIncentives data={income} base={base} timezone={context.account.planTimezone} remainingGoal={remaining}/>}
      {props.realm === "jobs" && context.navigation.data?.canReadOwnWallet && <ConfirmedAdmissionEarnings userId={userId} base={base} linkWallet/>}
      <div className={earningsStyles.details}>
        {(!hasLevelEarnings || worker) && <IncentiveTerms {...props} month={month}/>}
        <EarningsLinks base={base} month={month}/>
      </div>
      {worker && context.navigation.data?.canReadOwnWallet &&
        <div className={earningsStyles.wallet}><EarningsSummary userId={userId} base={base}/></div>}
    </div>;
  }
  const retry = <Anchor href={retryHref}>Retry monthly review</Anchor>;
  return <div className={planning.page}>
    <PlanningHeading title="Monthly Review" context={monthLabel(month) + " · Reporting calendar · " + context.account.planTimezone} controls={picker}/>
    {failed && <Feedback tone="warning">Financial records could not be loaded. {retry}</Feedback>}
    <TargetSummary title={monthLabel(month) + " results"} percent={percent}
      facts={[{label:"Monthly target", value: target !== null ? goal : "No recorded target"}, ...recordedEarningsFacts(value, admissions, remaining, hasLevelEarnings)]}
      note={failed ? "Financial records are unavailable for this month." : hasLevelEarnings ? "Includes verified job incentives, awarded bonuses and posted wallet activity for the selected month." : earnings?.status === "AVAILABLE" && value === null ? "There was no INR wallet for this reporting month." : value === null ? "Posted earnings are unavailable for this month." : "Earnings include posted INR credits and corrections for the selected month."}>
      <div className={planning.actions}><Link href={pageLink(base, "earnings-overview", {month})}>View earnings</Link>
        <Link href={pageLink(base, "worker-profile") + "&section=target#nicejobs-monthly-target"}>Manage current target</Link></div>
    </TargetSummary>
    <div className={planning.columns}>
      <Card as="section" shadow="none" className={ui.card}><h2>Highlights</h2>
        <ul className={styles.highlights}>
          <li><BookOpenCheck size={18}/><div><strong>Training</strong><p>{activityData?.trainingTotal != null ? `${activityData.trainingDone} of ${activityData.trainingTotal} activities assigned this month completed` : "No monthly training results available"}</p></div></li>
          <li><CheckCheck size={18}/><div><strong>Tasks</strong><p>{activityData?.tasksTotal != null ? `${activityData.tasksDone} of ${activityData.tasksTotal} tasks due this month completed` : "No monthly task results available"}</p></div></li>
          <li><CircleCheck size={18}/><div><strong>Admissions</strong><p>{admissions === null ? "Awaiting verified admissions" : admissions + " verified"}</p></div></li>
        </ul>{activityData?.feedback && <p className={ui.muted}>{activityData.feedback}</p>}
        {activity?.status === "UNAVAILABLE" && <Feedback tone="warning">Your activity records could not be loaded. {retry}</Feedback>}
      </Card>
      <Card as="section" shadow="none" className={ui.card}><h2>Plan ahead</h2>
        <ul className={styles.highlights}><li><Target size={18}/><div><strong>{monthLabel(month)} target</strong><p>{target === null ? "No target recorded for this month." : goal}</p></div></li>
          <li><Flag size={18}/><div><strong>Your next step</strong><p>{activityData?.nextMonth ?? (plan ? `Continue ${plan.title}.` : "Choose an opportunity and set your next goal.")}</p></div></li></ul>
        <LinkButton className={ui.button} href={pageLink(base,"vision",{planMonth:nextMonth})}
          endContent={<ArrowRight size={16}/>}>Plan for {monthLabel(nextMonth)}</LinkButton>
      </Card>
    </div>
  </div>;
}

export async function ParticipantEarningPlan(props: OverviewPageProps) {
  const {context,base,userId,query}=props;
  const timezone=context.account.planTimezone??context.account.timezone;
  const current=planCalendarMonth(new Date(),timezone), next=followingCalendarMonth(current);
  const journey = context.account.journey;
  const setupRequested = props.realm === "jobs" && query.editTarget === "setup";
  if (setupRequested && !journey.applicant) redirect(participantSignupBase(base) + "about-you");
  if (setupRequested && !journey.ecosystemComplete) redirect(participantSignupBase(base) + "next");
  const month = !setupRequested && query.planMonth === next ? next : current;
  const editorOpen = setupRequested || query.editTarget === "1";
  const target=targetForCycle(context.account.targetCycles??[],month)??context.account.target;
  const [facts,rates]=await Promise.all([month === current ? monthlyIncome(props, month) : null,
    props.worker ? dashboardRead(()=>readParticipantIncentives(userId,month)):null]);
  const value = facts?.value ?? null, count = facts?.admissions ?? null;
  const jobRates = facts?.income?.jobs.filter(job => job.rate) ?? [];
  const remaining=value!==null && target!==null ? BigInt(target)*100n-value : null;
  const safeRemaining=remaining!==null && remaining<0n?0n:remaining;
  const percent = target && value !== null ? Math.max(0, Math.min(100, Number(value * 100n / (BigInt(target) * 100n)))) : null;
  const retry = <Anchor href={pageLink(base, "vision", { planMonth: month, ...(editorOpen ? { editTarget: setupRequested ? "setup" : "1" } : {}) })}>Retry plan</Anchor>;
  const periods = <nav aria-label="Planning month" className={planning.periods}>
    {[current,next].map(period => <Link key={period} aria-current={month === period ? "page" : undefined}
      href={pageLink(base, "vision", { planMonth: period })}>{monthLabel(period)}</Link>)}</nav>;
  return <>
    <PlanningHeading title="My Earning Plan" context={monthLabel(month) + " · Planning calendar · " + timezone} controls={periods}/>
    {props.realm === "jobs" && <EarningsNavigation base={base} current="vision"/>}
    {facts?.failed && <Feedback tone="warning">Earnings could not be loaded. {retry}</Feedback>}
    <TargetSummary title={month === next ? "Next month’s target" : "This month’s target"} percent={percent}
      facts={[{label:"Planning target", value: target === null ? "Not set" : formatOverviewMoney(BigInt(target)*100n)},
        ...recordedEarningsFacts(value, count, safeRemaining, !!facts?.hasLevelEarnings)]}
      note={month === next ? "This target is for the next calendar month. Posted earnings will appear when that month begins." : facts?.hasLevelEarnings ? "Progress includes verified job incentives, awarded bonuses and posted wallet activity." : facts?.wallet?.status === "AVAILABLE" && value === null ? "Earnings will appear when an INR wallet is opened for this month." : value === null ? "Progress will appear when posted earnings are available." : "Progress uses verified, posted INR credits and corrections."}>
      <NativeDisclosure id="plan-target" key={month + String(editorOpen)} defaultOpen={editorOpen} title={target === null ? "Set monthly target" : "Edit monthly target"}>
        <MonthlyTargetForm initial={target} key={month + String(setupRequested)} targetMonth={month} mode={setupRequested ? "ONBOARDING" : "PROFILE"}
          reason={journey.preferences?.reason} minutes={journey.preferences?.minutes ?? journey.applicant?.minutes}/>
      </NativeDisclosure>
    </TargetSummary>
    <div className={planning.columns}>
      <section className={ui.card}><h2>Estimated admissions needed</h2>
        {safeRemaining !== null && jobRates.map(job => job.rate && <p key={job.jobKey}><strong>{job.title}</strong> · {
          ((safeRemaining + job.rate - 1n) / job.rate).toLocaleString("en-IN")} more at {formatOverviewMoney(job.rate)} per verified admission</p>)}
        {rates?.status === "UNAVAILABLE" ? <Feedback tone="warning">Incentive policies could not be loaded. {retry}</Feedback> :
          rates?.data?.length && target ? rates.data.map(p=>{
            const estimate=admissionEstimate(target,p);
            return <p key={p.id}><strong>{p.name}</strong> · {estimate ? estimate.admissions+" total verified admissions for this target" : "Estimate unavailable under these terms"}.</p>;
          }) : (!jobRates.length || target === null) && <p>{target === null ? "Set a target to estimate the admissions you need." : "An estimate requires a published admission policy."}</p>}
        <Link href={pageLink(base,"earnings-overview",{month:current})+(facts?.hasLevelEarnings ? "#job-incentives" : "#incentive-policy")}>View policy and calculations</Link>
      </section>
      <section className={ui.card}><h2>Suggested activity plan</h2>{context.account.journey.personalPlan && !context.account.journey.plan ?
        <><p>{dailyAvailabilityLabel(context.account.journey.personalPlan.minutes)} · {context.account.journey.personalPlan.reason}</p>
          <ol className={planning.steps}>{personalPlanSteps.map(step=><li key={step}>{step}</li>)}</ol></> :
        <p>{context.account.journey.plan?.daily?.[0]?.title ?? (props.worker ? "Review your assigned training and follow up on learners who agreed to be contacted." : personalPlanSteps[0])}</p>}
        <Link href={pageLink(base,"monthly-review",{month:current})}>Review {monthLabel(current)}</Link>
      </section>
    </div></>;
}
