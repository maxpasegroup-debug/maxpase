import { Inbox } from "lucide-react";
import styles from "./workforce-control-nav.module.css";
import { Link } from "@client/components/ui/navigation";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";

type Queue = Awaited<ReturnType<typeof workforceCommandCenter.overview>>["managerQueue"];

export function ManagerQueue({ queue, route }: { queue: Queue; route: (href: string) => string }) {
  const groups = [["applications", "Applications"], ["offers", "Offers ready for issue"], ["training", "Training reviews assigned to you"], ["missedTasks", "Missed tasks"], ["help", "Requests for help"]] as const;
  const visible = groups.filter(([key]) => queue[key] !== null);
  const waiting = visible.flatMap(([key, label]) => {
    const records = queue[key];
    return records?.length ? [{key, label, records}] : [];
  });
  return <section aria-labelledby="manager-queue-heading"><h2 id="manager-queue-heading">Manager queue</h2>
    {waiting.length ? <><p>Open a record to review it. Each group shows up to five items.</p><div className={styles.queueGroups}>
      {waiting.map(({key, label, records}) => <article key={key}><h3>{label}</h3><ul className="nj-command-items">
        {records.map(item => <li key={item.id}><Link href={route(item.href)}>{item.title}</Link><span>{item.detail}</span></li>)}
      </ul></article>)}</div></> : <div className={styles.queueState}><Inbox size={24} aria-hidden="true"/><div>
        <strong>{visible.length ? "Your queue is clear" : "Queue access is restricted"}</strong>
        <p>{visible.length ? "No records are waiting in the queues you can review." : "Your role has no review queues in this division."}</p>
      </div></div>}
  </section>;
}
