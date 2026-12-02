import type { ReactNode } from "react";
import s from "@client/app/app/nicejobs/overview-journey.module.css";

/** Shared task-detail layout for assigned work, training activities and demo tasks. */
export function MissionActivity({ caption, title, introduction, children, resources }: {
  caption: string; title: string; introduction?: ReactNode; children: ReactNode; resources: ReactNode;
}) {
  return <div className={s.split}>
    <section className={s.panel}>
      <p className={s.caption}>{caption}</p><h2 className={s.detailTitle}>{title}</h2>
      {introduction}<h3>Your Task</h3>{children}
    </section>
    {resources}
  </div>;
}
