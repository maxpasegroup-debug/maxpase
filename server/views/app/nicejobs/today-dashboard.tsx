import { ArrowRight, BookOpen, BriefcaseBusiness, CalendarDays, Check, ChevronRight, ClipboardList, Flag, FolderOpen, Headphones, LockKeyhole, Route, Target, UsersRound } from "lucide-react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Image } from "@client/components/ui/media";
import { Progress } from "@client/components/ui/primitives";
import { formatOverviewMoney } from "@server/services/nicejobs/overview-progress";
import type { ReactNode } from "react";
import s from "@client/app/app/nicejobs/today-dashboard.module.css";

type TodayProps = {
  base: string; name: string; greeting: string; date?: string; intro: string; applicationsLabel?: string;
  levels?: { name: string; state: string; href: string }[];
  target: number | null; earned: bigint | null; remaining: bigint | null; percentage: number | null;
  admissionLabel?: string; earningsUnavailable?: boolean; active?: number; pipeline?: string;
  title: string; description: string; button: string; missionHref: string; progress?: number; retry?: boolean;
  jobBoard?: ReactNode; jobJourneys?: ReactNode;
};

const tools = [
  { name: "Find a job", view: "opportunities", detail: "Open roles and incentives", Icon: BriefcaseBusiness },
  { name: "Training", view: "training-resources", detail: "Lessons and assigned activities", Icon: BookOpen },
  { name: "Job materials", view: "share-resources", detail: "Files and links for your role", Icon: FolderOpen },
  { name: "Admissions", view: "admission-tracker", detail: "Enquiries and follow-ups", Icon: UsersRound },
  { name: "Practice room", view: "practice-room", detail: "Rehearse a conversation", Icon: Headphones },
];

export function TodayDashboard({ base, name, greeting, date, intro, applicationsLabel = "My applications", levels = [], target, earned, remaining, percentage,
  admissionLabel, earningsUnavailable, active, pipeline, title, description, button, missionHref, progress, retry, jobBoard, jobJourneys }: TodayProps) {
  const href = (view: string) => base + "?" + new URLSearchParams({ view });
  const firstName = name.trim().split(/\s+/)[0];
  const reached = percentage !== null && earned !== null && target ? Math.max(0, Math.min(100, percentage)) : null;
  return <div className={s.page}>
    <header className={s.welcome}>
      <div className={s.welcomeCopy}>
        {date && <p className={s.date}><CalendarDays size={15} aria-hidden="true"/>{date}</p>}
        <h1><span className={s.salutation}>{greeting}{firstName && ","}</span>{firstName && " " + firstName}</h1>
        <Link className={s.applicationLink} href={href("my-applications")}><ClipboardList size={16} aria-hidden="true"/>{applicationsLabel} <ChevronRight size={16} aria-hidden="true"/></Link>
      </div>
      <Image className={s.welcomeArt} src="/images/nicejobs-design-team.webp" alt="" width={960} height={547}
        sizes="(max-width: 480px) 12rem, (max-width: 840px) min(43vw, 18rem), min(23vw, 18rem)" preload/>
    </header>

    {jobBoard ? <div className={s.latestJobs}>{jobBoard}
      <div className={s.nextLink}><Flag size={15} aria-hidden="true"/><span>Your next step</span><strong>{title}</strong>
        <Anchor href={missionHref}>{button}<ArrowRight size={15} aria-hidden="true"/></Anchor></div>
    </div> : <section className={s.mission} aria-labelledby="today-mission">
      <div className={s.sectionHead}><p className={s.kicker}><Flag size={16} aria-hidden="true"/>Your next step</p>
        {missionHref !== href("missions") && <Link className={s.textLink} href={href("missions")}>All missions <ChevronRight size={15} aria-hidden="true"/></Link>}</div>
      <div className={s.missionBody}><div><h2 id="today-mission">{retry ? "Your next step couldn’t load" : title}</h2>{!retry && <p>{description}</p>}</div>
        {retry ? <Anchor className={s.primary} href={missionHref}>{button}</Anchor>
          : <Link className={s.primary} href={missionHref} prefetch={false}>{button}<ArrowRight size={17} aria-hidden="true"/></Link>}</div>
      {progress != null && <Progress label="Mission progress" size="sm" value={progress} showValueLabel/>}
    </section>}

    <section className={s.goal} aria-labelledby="today-goal">
      <div className={s.sectionHead}><h2 id="today-goal"><Target size={18} aria-hidden="true"/>Monthly earning goal</h2>
        <Link className={s.textLink} href={href("vision")}>{target ? "Earning plan" : "Set a goal"} <ChevronRight size={15} aria-hidden="true"/></Link></div>
      <div className={s.goalBody}>
        <div className={s.goalSummary}>
          <strong className={s.goalAmount}>{target ? formatOverviewMoney(BigInt(target) * 100n) : "Choose your target"}</strong>
          {reached !== null && <div className={s.goalProgress}>
            <progress aria-label="Goal reached" aria-valuetext={percentage + "%"} max={100} value={reached}/>
            <span aria-hidden="true">{percentage}%</span>
          </div>}
          {earned !== null ? <dl className={s.metrics}><div><dt>Earned this month</dt><dd>{formatOverviewMoney(earned)}</dd></div>
            {remaining !== null && <div><dt>Left to reach your goal</dt><dd>{formatOverviewMoney(remaining)}</dd></div>}</dl>
            : <p className={s.goalNote}>{earningsUnavailable ? "Your earnings couldn’t load." : target ? "Your progress will appear when earnings are posted." : "Set the amount you’d like to work towards this month."}</p>}
        </div>
        <span className={s.goalCoin} aria-hidden="true">₹</span>
      </div>
      <div className={s.goalFoot}>
        <Link className={s.earningsLink} href={href("earnings-overview")}>View earnings <ArrowRight size={15} aria-hidden="true"/></Link>
        {admissionLabel && <small>{admissionLabel}</small>}
      </div>
    </section>

    <section className={s.journey} aria-labelledby="today-journey">
      <div className={s.sectionHead}><div><h2 id="today-journey"><Route size={19} aria-hidden="true"/>Your opportunity journey</h2>{!jobJourneys && <p>{intro}</p>}</div>
        <Link className={s.textLink} href={href("journey-map")}>View journey <ChevronRight size={15} aria-hidden="true"/></Link></div>
      {jobJourneys || (!!levels.length && <ol className={s.levels}>{levels.map(level => {
        const Icon = level.state === "Completed" ? Check : level.state === "Active" || level.state === "Available" ? Flag : LockKeyhole;
        return <li key={level.href}><Link className={s.journeyCard} href={level.href} data-state={level.state}><span className={s.marker}><Icon size={24} aria-hidden="true"/></span>
          <strong>{level.name}</strong><small>{level.state}</small></Link></li>;
      })}</ol>)}
    </section>

    <section className={s.tools} aria-labelledby="today-tools">
      <div className={s.sectionHead}><h2 id="today-tools">Your workspace</h2>
        <Link className={s.textLink} href={href("progress-30")}>30-day progress <ChevronRight size={15} aria-hidden="true"/></Link></div>
      {/* From Uiverse.io by gharsh11032000 - https://uiverse.io/gharsh11032000/selfish-owl-57
          MIT License, Copyright (c) gharsh11032000 (Harsh Gupta) */}
      <nav aria-label="Today’s shortcuts" className={s.tiles}>
        {tools.map(({ name, view, detail, Icon }) =>
          <Link key={view} className={s.toolCard} href={href(view)} prefetch={false}>
            <span className={s.toolFace} aria-hidden="true"><Icon size={48}/><strong>{name}</strong></span>
            <span className={s.toolContent}>
              <strong>{name}</strong>
              <small>{view === "opportunities" && active ? active + (active === 1 ? " active opportunity" : " active opportunities")
                : view === "admission-tracker" && pipeline ? pipeline : detail}</small>
            </span>
          </Link>)}
      </nav>
    </section>
  </div>;
}
