"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays, CheckCheck, ChevronDown, CircleAlert, ClipboardCheck } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import styles from "./director-dashboard.module.css";

type QueueItem = { id: string; title: string; owner: string | null; detail: string; href: string | null; due?: string };
export type WorkQueue = { key: "reviews" | "attention" | "scheduled"; label: string; items: QueueItem[] };
const icons = { reviews: ClipboardCheck, attention: CircleAlert, scheduled: CalendarDays };
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function DirectorWorkQueue({ queues, fullHref, expanded = false }: { queues: WorkQueue[]; fullHref: string | null; expanded?: boolean }) {
  const [selected, setSelected] = useState<WorkQueue["key"]>();
  if (!queues.length && !fullHref && !expanded) return null;
  const available = queues.filter(item => item.items.length > 0);
  const queue = available.find(item => item.key === selected) ?? available[0];
  function rows(queue: WorkQueue, items: QueueItem[]) {
    const Icon = icons[queue.key];
    return <ul aria-label={queue.label} className={styles.queueList}>{items.map(item => <li key={item.id}>
      <span className={styles.queueIcon} data-kind={queue.key}><Icon size={17} aria-hidden="true"/></span>
      <span className={styles.listCopy}>{item.href ? <Link href={item.href} prefetch={false}>{item.title}</Link> : <strong>{item.title}</strong>}
        <small>{item.owner && <>{item.owner} · </>}{item.detail}</small></span>
      {item.due && <time dateTime={item.due}>{date.format(new Date(item.due))}</time>}
    </li>)}</ul>;
  }
  return <section className={styles.panel} aria-labelledby="work-queue-title">
    <header className={styles.panelHeading}><h2 id="work-queue-title">{expanded ? "Outstanding work" : "Work queue"}</h2>
      {fullHref && <Link href={fullHref}>Review outstanding work <ArrowRight size={14} aria-hidden="true"/></Link>}</header>
    {available.length > 1 && <div className={styles.queueFilters} role="group" aria-label="Work queue filters">
      {available.map(item => <Button size="sm" variant="light" key={item.key} type="button" aria-pressed={queue.key === item.key}
        onPress={() => setSelected(item.key)}>{item.label}</Button>)}
    </div>}
    <div aria-live="polite">
      {queue ? <div key={queue.key}>{rows(queue, expanded ? queue.items : queue.items.slice(0, 4))}
        {!expanded && queue.items.length > 4 && <details className={styles.moreQueue}><summary>More items ({queue.items.length - 4}) <ChevronDown size={14} aria-hidden="true"/></summary>{rows(queue, queue.items.slice(4))}</details>}
      </div> : <p className={styles.queueEmpty}><CheckCheck size={18} aria-hidden="true"/>{expanded && !queues.length ? "No review queues are available in this division." : "Your work queue is clear."}</p>}
    </div>
  </section>;
}
