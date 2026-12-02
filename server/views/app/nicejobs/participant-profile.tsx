import type { ReactNode } from "react";
import { Card, CardBody, CardHeader } from "@client/components/ui/primitives";
import styles from "@client/app/app/nicejobs/participant-profile.module.css";

export function ProfileSetting({ id, title, icon, action, children }: {
  id: string; title: string; icon: ReactNode; action?: ReactNode; children: ReactNode;
}) {
  return <Card as="section" aria-labelledby={id} radius="lg" shadow="none" className={styles.page + " " + styles.card}>
    <CardHeader className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 pb-0 pt-5 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className={styles.icon} aria-hidden="true">{icon}</span><h2 className={styles.cardTitle} id={id} tabIndex={-1}>{title}</h2>
      </div>
      {action}
    </CardHeader>
    <CardBody className="min-w-0 gap-3 overflow-visible p-5 sm:p-6">{children}</CardBody>
  </Card>;
}
