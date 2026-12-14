"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays, CheckCheck, ChevronDown, CircleAlert, ClipboardCheck } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import styles from "./director-dashboard.module.css";

type QueueItem = { id: string; title: string; detail: string; href: string | null; due?: string };
export type WorkQueue = { key: "reviews" | "attention" | "scheduled"; label: string; empty: string; items: QueueItem[] };
const icons = { reviews: ClipboardCheck, attention: CircleAlert, scheduled: CalendarDays };
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function DirectorWorkQueue({ queues, fullHref }: { queues: WorkQueue[]; fullHref: string | null }) {
  const [selected, setSelected] = useState<WorkQueue["key"]>();
  const queue = queues.find(item => item.key === selected) ?? queues.find(item => item.items.length) ?? queues[0];
  if (!queue) return null;
  const Icon = icons[queue.key];
  function rows(items: QueueItem[]) {
    return <ul className={styles.queueList}>{items.map(item => <li key={item.id}>
      <span className={styles.queueIcon} data-kind={queue.key}><Icon size={17} aria-hidden="true"/></span>
      <span className={styles.listCopy}>{item.href ? <Link href={item.href} prefetch={false}>{item.title}</Link> : <strong>{item.title}</strong>}
        <small>{item.detail}</small></span>
      {item.due && <time dateTime={item.due}>{date.format(new Date(item.due))}</time>}
    </li>)}</ul>;
  }
  return <section className={styles.panel} aria-labelledby="work-queue-title">
    <header className={styles.panelHeading}><h2 id="work-queue-title" tabIndex={-1}>Work queue</h2>
      {fullHref && <Link href={fullHref}>Open queue <ArrowRight size={14} aria-hidden="true"/></Link>}</header>
    <div className={styles.queueFilters} role="group" aria-label="Work queue filters">
      {queues.map(item => <Button size="sm" variant="light" key={item.key} type="button" aria-pressed={queue.key === item.key}
        onPress={() => setSelected(item.key)}>{item.label}</Button>)}
    </div>
    <div key={queue.key} aria-live="polite">
      {queue.items.length ? <>{rows(queue.items.slice(0, 4))}
        {queue.items.length > 4 && <details className={styles.moreQueue}><summary>More items ({queue.items.length - 4}) <ChevronDown size={14} aria-hidden="true"/></summary>{rows(queue.items.slice(4))}</details>}
      </> : <div className={styles.taskEmpty}><span><CheckCheck size={22} aria-hidden="true"/></span><strong>{queue.empty}</strong></div>}
    </div>
  </section>;
}
