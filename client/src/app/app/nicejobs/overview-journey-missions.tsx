"use client";

import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, ClipboardList, Flame, Headphones, MessageCircle, Play, Trophy, UsersRound } from "lucide-react";
import { Button, Checkbox, Progress } from "@client/components/ui/primitives";
import { LinkButton } from "@client/components/ui/link-button";
import { Link } from "@client/components/ui/navigation";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Feedback } from "@client/components/ui/feedback";
import { Disclosure } from "@client/components/ui/disclosure";
import { Image } from "@client/components/ui/media";
import s from "./overview-journey.module.css";

export type MissionSummary = {
  key: string; title: string; subtitle: string; href: string; group: "learn" | "work" | "record";
  due: string | null; completed: boolean; completedDay: string | null; actionLabel?: string;
  status?: "Available" | "In Progress" | "Pending Verification" | "Completed" | "Locked";
  opportunity?: string; category?: string; minutes?: number | null; required?: boolean; progress?: number; recurring?: boolean;
};
const practice = [
  { key: "learn", title: "Learn & Practice", subtitle: "Program Introduction", heading: "Program Introduction",
    description: "Practise introducing the PBA program at AIRA Startup Skool to a prospective learner.",
    tasks: ["Review the program introduction", "Read the key talking points", "Practise your introduction aloud"] },
  { key: "work", title: "Do the Task", subtitle: "Practise three learner conversations", heading: "Talk to potential learners",
    description: "Rehearse three learner conversations in the practice room before starting an assigned outreach task.",
    tasks: ["Ask what the learner wants to study", "Explain where to find the published program details", "Agree on a follow-up question"] },
  { key: "record", title: "Update Progress", subtitle: "Review your conversations", heading: "Review your conversations",
    description: "Think through your practice conversations and choose one thing to improve next time.",
    tasks: ["Summarise the learner’s question", "Identify a point that needs confirmation", "Choose your next practice goal"] },
] as const;
const icons = { learn: Play, work: UsersRound, record: ClipboardList };
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
type SavedPractice = Record<string, string>;
const emptySnapshot = () => "";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("nicejobs-practice-updated", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("nicejobs-practice-updated", callback);
  };
}
function usePractice(userId: string) {
  const key = "nicejobs.mission-practice.v1." + userId;
  const snapshot = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
  }, emptySnapshot);
  let saved: SavedPractice = {};
  try {
    const value = JSON.parse(snapshot) as SavedPractice;
    saved = Object.fromEntries(practice.filter(item => datePattern.test(value[item.key])).map(item => [item.key, value[item.key]]));
  } catch { /* A new account has no practice history on this device. */ }
  function complete(id: string, day: string) {
    try {
      const prior = JSON.parse(localStorage.getItem(key) || "{}");
      localStorage.setItem(key, JSON.stringify({ ...prior, [id]: day }));
      window.dispatchEvent(new Event("nicejobs-practice-updated"));
      return true;
    } catch { return false; }
  }
  return { saved, complete };
}
function href(base: string, view: string, extra: Record<string, string> = {}) {
  return base + "?" + new URLSearchParams({ view, ...extra }).toString();
}
function dayOffset(day: string, days: number) {
  const value = new Date(day + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function MissionList({ base, userId, today, missions, showPractice, tab, truncated }: {
  base: string; userId: string; today: string; missions: MissionSummary[]; showPractice: boolean; tab: string; truncated: boolean;
}) {
  const { saved } = usePractice(userId);
  const rows = showPractice ? practice.map((item): MissionSummary => ({
    ...item, required:false, group: item.key, due: saved[item.key] || today, completed: !!saved[item.key], completedDay: saved[item.key] ?? null,
    href: href(base, "mission-details", { practice: item.key }),
  })) : missions;
  const params = useSearchParams();
  const status = params?.get("status") ?? "";
  const opportunity = params?.get("opportunity") ?? "";
  const category = params?.get("category") ?? "";
  const filters = Object.fromEntries(Object.entries({ status, opportunity, category }).filter(([, value]) => value));
  function updateFilters(changes: Record<string, string>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  const stateOf = (row: MissionSummary) => row.status ?? (row.completed ? "Completed" : "Available");
  const opportunities = [...new Set(rows.map(r => r.opportunity).filter((s): s is string => !!s))];
  const categories = [...new Set(rows.map(r => r.category ?? r.group))];
  const statuses = ["Available", "In Progress", "Pending Verification", "Completed", "Locked"];
  const matches = (row: MissionSummary) => (!status || stateOf(row) === status) &&
    (!opportunity || row.opportunity === opportunity) && (!category || (row.category ?? row.group) === category);
  const options = (all: string[]) => [{ value: "", label: "All" }, ...all.map(value => ({ value, label: value }))];
  const monday = dayOffset(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7));
  const sunday = dayOffset(monday, 6);
  const completed = rows.filter(item => item.completed);
  const days = new Set(completed.map(item => item.completedDay).filter(Boolean));
  let streak = 0;
  let cursor = days.has(today) ? today : dayOffset(today, -1);
  while (days.has(cursor)) { streak++; cursor = dayOffset(cursor, -1); }
  const daily = rows.filter(item => item.completed ? item.completedDay === today : stateOf(item) !== "Locked" && (!item.due || item.due <= today));
  const weekly = rows.filter(item => {
    const date = item.completedDay ?? item.due;
    return date ? date >= monday && date <= sunday : !item.completed;
  });
  const buckets = [
    { key: "today", name: "Today", rows: daily }, { key: "week", name: "This Week", rows: weekly },
    { key: "all", name: "All missions", rows }, { key: "in-progress", name: "In progress", rows: rows.filter(r => stateOf(r) === "In Progress") },
    { key: "pending", name: "Pending verification", rows: rows.filter(r => stateOf(r) === "Pending Verification") },
    { key: "completed", name: "Completed", rows: completed }, { key: "locked", name: "Locked", rows: rows.filter(r => stateOf(r) === "Locked") },
    { key: "by-opportunity", name: "By opportunity", rows: rows.filter(r => !!r.opportunity).sort((a,b) => (a.opportunity ?? "").localeCompare(b.opportunity ?? "")) },
    { key: "recurring", name: "Recurring", rows: rows.filter(r => r.recurring) }
  ];
  const chosen = buckets.find(item => item.key === tab) ?? buckets[0];
  const visible = chosen.rows.filter(matches);
  const done = daily.filter(item => item.completed).length;
  const percent = daily.length ? Math.round(100 * done / daily.length) : 0;
  return <div className={s.split}>
    <section className={s.stack} aria-label="Mission list">
      {showPractice && <p className={s.note}>Optional self-guided practice. Your checklist is saved on this device.</p>}
      <nav className={s.tabs} aria-label="Mission period">{buckets.slice(0, 3).map(bucket =>
        <LinkButton key={bucket.key} href={href(base, "missions", { tab: bucket.key, ...filters })} prefetch={false} size="sm"
          aria-current={chosen.key === bucket.key ? "page" : undefined}>{bucket.name} ({bucket.rows.length})</LinkButton>)}</nav>
      <Disclosure title={Object.keys(filters).length ? "Mission filters (" + Object.keys(filters).length + ")" : "Mission filters"}
        defaultOpen={Object.keys(filters).length > 0 || buckets.indexOf(chosen) > 2}>
        <nav className={s.tabs} aria-label="More mission views">{buckets.slice(3).map(bucket =>
          <LinkButton key={bucket.key} href={href(base, "missions", { tab: bucket.key, ...filters })} prefetch={false} size="sm"
            aria-current={chosen.key === bucket.key ? "page" : undefined}>{bucket.name} ({bucket.rows.length})</LinkButton>)}</nav>
        <div className={s.filterFields}><ChoiceField label="Status" value={status} onValueChange={value => updateFilters({ status: value })} options={options(statuses)}/>
          <ChoiceField label="Opportunity" value={opportunity} onValueChange={value => updateFilters({ opportunity: value })} options={options(opportunities)}/>
          <ChoiceField label="Category" value={category} onValueChange={value => updateFilters({ category: value })} options={options(categories)}/></div>
      </Disclosure>
      <div className={s.panelHeading}><h2 aria-live="polite">{chosen.name} · {visible.length} {visible.length === 1 ? "mission" : "missions"}</h2>
        {Object.keys(filters).length > 0 && <Button size="sm" variant="light" onPress={() => updateFilters({ status: "", opportunity: "", category: "" })}>Reset filters</Button>}</div>
      {visible.map(row => {
        const Icon = row.completed ? CheckCircle2 : icons[row.group];
        return <article className={s.task} key={row.key}><span className={s.tileIcon}><Icon size={20}/></span>
          <div><h2>{row.title}</h2><p>{row.subtitle}</p>
            <small>{[row.opportunity, row.category, row.minutes ? row.minutes+" min" : undefined, row.required === undefined ? undefined : row.required ? "Required" : "Optional", stateOf(row)].filter(Boolean).join(" · ")}</small>
            {row.progress !== undefined && <Progress size="sm" aria-label={row.title+" progress"} showValueLabel value={row.progress}/>}</div>
          <LinkButton href={row.href} aria-label={`${row.actionLabel ?? (row.completed ? "Review" : "Start")} ${row.title}`} size="sm" prefetch={false} className={s.primary}>{row.actionLabel ?? (row.completed ? "Review" : "Start")}</LinkButton>
        </article>;
      })}
      {!visible.length && <div className={s.empty}><p>{Object.keys(filters).length ? "No missions match these filters." : "No missions in this view."}</p>
        {chosen.key !== "all" && <Link className={s.inlineAction} href={href(base, "missions", { tab: "all" })}>Browse all missions <ArrowRight size={14}/></Link>}</div>}
      {truncated && <Link href={href(base, "my-onboarding", {section:"records"})}>Open all training records <ArrowRight size={14}/></Link>}
    </section>
    <aside className={s.stack}>
      <section className={s.panel}><h2>{showPractice ? "Today’s practice" : "Today’s Progress"}</h2><div className={s.progressValue}><strong>{percent}%</strong><span>{done} of {daily.length} completed</span></div>
        <Progress size="sm" aria-label={showPractice ? "Local practice progress" : "Today’s mission progress"} value={percent}/></section>
      <section className={s.panel}><span className={s.tileIcon}><Flame size={20}/></span><h2>Streak</h2><p>{streak} {streak === 1 ? "day" : "days"}{truncated ? " in the records shown" : ""}</p></section>
      <section className={s.panel}><span className={s.tileIcon}><Trophy size={20}/></span><h2>{done && done === daily.length ? "All done today" : "Keep going!"}</h2>
        <p>{daily.length > done ? (daily.length - done) + " more " + (daily.length - done === 1 ? "mission" : "missions") + " to complete today." : "Open your journey for the next opportunity."}</p></section>
    </aside>
  </div>;
}

export function PracticeDetail({ base, userId, today, practiceId, media, worker }: {
  base: string; userId: string; today: string; practiceId: string; media?: ReactNode; worker: boolean;
}) {
  const item = practice.find(row => row.key === practiceId);
  const { saved, complete } = usePractice(userId);
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState(false);
  if (!item) return <Feedback>This exercise is unavailable. <Link href={href(base,"missions")}>Return to My Missions</Link></Feedback>;
  const done = !!saved[item.key];
  return <div className={s.split}>
    <section className={s.panel}><p className={s.caption}>Optional self-guided practice</p><h2 className={s.detailTitle}>{item.heading}</h2>
      <p>{item.description}</p>
      {item.key === "learn" && <div className={s.recording}>
        <Image alt="" width={750} height={350} src="/images/nicejobs-guided-practice.webp" sizes="(max-width: 800px) 94vw, 55vw" />
        {media}
      </div>}
      {item.key === "work" && <LinkButton prefetch={false} href={href(base, "practice-room")} className={s.secondary} startContent={<MessageCircle size={16}/>}>Open conversation practice</LinkButton>}
      <h3>Your Task</h3>
      <div className={s.checklist}>{item.tasks.map(label =>
        <Checkbox key={label} isSelected={done || checked.includes(label)} isDisabled={done}
          onValueChange={selected => setChecked(previous => selected ? [...previous, label] : previous.filter(value => value !== label))}>{label}</Checkbox>)}</div>
      <div className={s.actionLine}><Button size="sm" color="primary" className={s.primary} isDisabled={done || checked.length !== item.tasks.length}
        startContent={done ? <Check size={16}/> : undefined} onPress={() => setError(!complete(item.key, today))}>
        {done ? "Practice completed" : "Mark practice complete"}</Button></div>
      {error && <Feedback tone="danger">Your browser could not save this practice. Enable site storage and try again.</Feedback>}
      <small className={s.note}>Your practice checklist is saved on this device.</small>
    </section>
    <aside className={s.panel}><h2>Resources</h2>
      <Disclosure title="Program Brochure (PDF)"><p>Your program provides its current brochure through assigned resources.</p>
        <Link prefetch={false} className={s.resource} href={worker ? href(base, "worker-resources", { search: "brochure", resourceType: "PDF" }) : href(base, "training-resources", { topic: "aira" })}>
          <BookOpen size={17}/>{worker ? "Find assigned brochures" : "Open the program training guide"}<ArrowRight size={14}/>
        </Link>
      </Disclosure>
      <Disclosure title="Key talking points"><ul><li>Ask about the learner’s interests and goals.</li><li>Use the published program description for course details, fees and eligibility.</li><li>Offer the official application link when the learner is ready.</li></ul></Disclosure>
      <Disclosure title="Sample conversation"><p>“Which program are you interested in? Let’s look at its requirements together. What would you like to know before applying?”</p></Disclosure>
      <Link prefetch={false} className={s.resource} href={href(base, "practice-room")}><Headphones size={17}/> Practice scripts <ArrowRight size={14}/></Link>
    </aside>
  </div>;
}
export function MissionBack({ base }: { base: string }) {
  return <Link prefetch={false} className={s.back} href={href(base, "missions")}><ArrowLeft size={16}/> My Missions</Link>;
}
