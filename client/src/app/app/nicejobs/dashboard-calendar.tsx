"use client";

import { useState } from "react";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import styles from "./director-dashboard.module.css";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function DashboardCalendar({ from, to, today, reportHref }: { from: string; to: string; today: string; reportHref: string }) {
  const [month, setMonth] = useState(from.slice(0, 7) + "-01");
  const first = new Date(month);
  function daysFromStart(day: number) {
    const date = new Date(first);
    date.setUTCDate(day);
    return date;
  }
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const days = new Date(next.getTime() - 1).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const end = isoDay(daysFromStart(days));
  const currentMonth = today.slice(0, 7) === month.slice(0, 7);
  function report(start: string, end: string) {
    const target = new URL(reportHref, "https://nicejobs.local");
    target.searchParams.set("registrationFrom", start);
    target.searchParams.set("registrationTo", end);
    return target.pathname + target.search + "#dashboard-trends";
  }
  function changeMonth(delta: number) {
    const date = new Date(first);
    date.setUTCMonth(date.getUTCMonth() + delta);
    setMonth(isoDay(date));
  }
  return <section className={styles.calendar} aria-labelledby="reporting-calendar-title">
    <header className={styles.panelHeading}><h2 id="reporting-calendar-title"><CalendarDays size={17} aria-hidden="true" /> Reporting calendar</h2></header>
    <div className={styles.calendarBody}>
      <div className={styles.monthNav}>
        <Button isIconOnly size="sm" variant="light" aria-label="Previous month" isDisabled={month === "0000-01-01"} onPress={() => changeMonth(-1)}><ChevronLeft size={16} /></Button>
        <strong aria-live="polite">{monthLabel.format(first)}</strong>
        <Button isIconOnly size="sm" variant="light" aria-label="Next month" isDisabled={currentMonth} onPress={() => changeMonth(1)}><ChevronRight size={16} /></Button>
      </div>
      <div className={styles.calendarGrid}>
        {weekdays.map(day => <span key={day} className={styles.weekday}>{day}</span>)}
        {Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
          const day = i - offset + 1;
          const date = daysFromStart(day);
          if (day < 1 || day > days) return <span key={i} aria-hidden="true" className={styles.outsideDay}>{date.getUTCDate()}</span>;
          const iso = isoDay(date);
          if (iso > today) return <span key={i} className={styles.futureDay}>{day}</span>;
          return <Link key={i} href={report(iso, iso)} prefetch={false} className={styles.day}
            data-in-range={iso >= from && iso <= to} data-boundary={iso === from || iso === to} aria-current={iso === today ? "date" : undefined}
            aria-label={"View trends for " + dateLabel.format(date)}>{day}</Link>;
        })}
      </div>
    </div>
    <footer className={styles.calendarFoot}><span>Choose a day to filter trends</span>
      <Link href={report(month, currentMonth ? today : end)} prefetch={false}>View month <ArrowUpRight size={13} aria-hidden="true" /></Link>
    </footer>
  </section>;
}
