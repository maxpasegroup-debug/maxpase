import type { ReactNode } from "react";
import { ArrowRight, CalendarDays, ChartNoAxesCombined, ChevronRight, CircleHelp, History, Target, UsersRound, Wallet } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { formatOverviewMoney } from "@server/services/nicejobs/overview-progress";
import s from "@client/app/app/nicejobs/earnings-overview.module.css";

const sections = [
  { view: "earnings-overview", label: "Overview", Icon: Wallet },
  { view: "vision", label: "My Earning Plan", Icon: Target },
  { view: "progress-30", label: "30-Day Progress", Icon: ChartNoAxesCombined },
] as const;

export function EarningsNavigation({ base, current }: { base: string; current: typeof sections[number]["view"] }) {
  return <nav className={s.sections} aria-label="My Earnings">
    {sections.map(({ view, label, Icon }) => <Link key={view} href={base + "?view=" + view}
      aria-current={view === current ? "page" : undefined} prefetch={false}>
      <Icon size={17} aria-hidden="true"/><span>{label}</span>
    </Link>)}
  </nav>;
}

export function EarningsHeading({ base, timezone, picker, demo = false }: { base?: string; timezone: string; picker: ReactNode; demo?: boolean }) {
  return <>
    <header className={s.heading}>
      <div><h1>My Earnings</h1><p>{demo ? "Demo earnings" : "Monthly overview"} · {timezone}</p></div>
      {picker}
    </header>
    {base && <EarningsNavigation base={base} current="earnings-overview"/>}
  </>;
}

type EarningsCardProps = {
  base: string;
  goal: bigint | null;
  currentMonth: boolean;
  value: bigint | null;
  percent: number | null;
  remaining: bigint | null;
  admissions: number | null;
  source: string;
  emptyLabel?: string; jobEarnings?: boolean;
};

export function EarningsCard({ base, jobEarnings, goal, currentMonth, value, percent, remaining, admissions, source, emptyLabel = "Not available" }: EarningsCardProps) {
  const editGoal = base + "?view=worker-profile&section=target#nicejobs-monthly-target";
  return <div className={s.summary}>
    <section className={s.goal} aria-labelledby="earnings-goal">
      <h2 id="earnings-goal"><Target size={19} aria-hidden="true"/>{currentMonth ? "Monthly goal" : "Recorded monthly goal"}</h2>
      <p className={goal === null ? s.emptyAmount : s.amount}>{goal === null ? "No goal set" : formatOverviewMoney(goal)}</p>
      {percent !== null && remaining !== null && <div className={s.progress}>
        <div><span>{remaining === 0n ? "Goal reached" : formatOverviewMoney(remaining) + " to go"}</span><strong>{percent}%</strong></div>
        <progress aria-label="Monthly goal progress" max={100} value={percent}/>
      </div>}
      <Link className={s.goalAction} href={editGoal}>{currentMonth ? goal === null ? "Set monthly goal" : "Edit monthly goal" : "Manage current goal"} <ArrowRight size={16} aria-hidden="true"/></Link>
    </section>
    <section className={s.posted} aria-labelledby="earnings-posted">
      <h2 id="earnings-posted"><Wallet size={19} aria-hidden="true"/>{jobEarnings ? "Monthly earnings" : "Posted earnings"}</h2>
      <p className={value === null ? s.emptyAmount : s.amount}>{value === null ? emptyLabel : formatOverviewMoney(value)}</p>
      <p className={s.note}>{source}</p>
      {admissions !== null && <dl className={s.admissions}><div><dt>Verified admissions</dt><dd>{admissions}</dd></div></dl>}
    </section>
  </div>;
}

export function EarningsLinks({ base, month }: { base: string; month: string }) {
  const entries = [
    { label: "Earnings history", href: base + "?view=worker-incentives", Icon: History },
    { label: "Monthly review", href: base + "?" + new URLSearchParams({view: "monthly-review", month}), Icon: CalendarDays },
    { label: "Admission breakdown", href: base + "?view=admission-tracker", Icon: UsersRound },
    { label: "Earnings support", href: base + "?view=worker-help&topic=chat&question=earnings#support-topic", Icon: CircleHelp },
  ];
  return <nav className={s.panel} aria-labelledby="earnings-links">
    <h2 id="earnings-links">Activity and support</h2>
    <ul className={s.links}>{entries.map(({href, label, Icon}) => <li key={href}>
      <Link href={href}><Icon size={18} aria-hidden="true"/><span>{label}</span><ChevronRight size={16} aria-hidden="true"/></Link>
    </li>)}</ul>
  </nav>;
}
