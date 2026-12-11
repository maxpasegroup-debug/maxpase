import type { ReactNode } from "react";
import u from "@client/app/app/nicejobs/training-detail.module.css";
import s from "@client/app/app/nicejobs/overview-journey.module.css";

/** Shared task-detail layout for assigned work, training activities and demo tasks. */
export function MissionActivity({ caption, title, status, introduction, children, resources }: {
  caption: string; title: string; status?: string; introduction?: ReactNode; children: ReactNode; resources: ReactNode;
}) {
  return <><header className={u.hero}><div className={u.meta}>{caption}{status && <span className={s.missionStatus} data-status={status}>{status}</span>}</div>
    <h1>{title}</h1></header>
    <div className={s.split}><section className={s.panel}>{introduction}
      <h2>Your task</h2>{children}
    </section>{resources}</div></>;
}
