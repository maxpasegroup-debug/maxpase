import type { ReactNode } from "react";
import { Flag } from "lucide-react";
import { Progress } from "@client/components/ui/primitives";
import d from "@client/app/app/nicejobs/demo-level.module.css";
import u from "@client/app/app/nicejobs/training-detail.module.css";

export function LevelSummary({ number, title, status, description, progress, children }: {
  number: number; title: string; status: string; description?: string; progress?: number; children?: ReactNode;
}) {
  return <header className={u.hero}>
    <div className={u.meta}><Flag size={16} aria-hidden="true"/>Level {number}<span className={d.status} data-status={status}>{status}</span></div>
    <h1>{title}</h1>{description && <p>{description}</p>}
    {progress !== undefined && <Progress size="sm" label="Required level progress" showValueLabel value={progress}/>}
    {children && <div className={u.actions}>{children}</div>}
  </header>;
}
