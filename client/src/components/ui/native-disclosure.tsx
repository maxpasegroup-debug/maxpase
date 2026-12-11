import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./disclosure.module.css";

export function NativeDisclosure({ title, className, children, id, defaultOpen }: {
  title: ReactNode; className?: string; children: ReactNode; id?: string; defaultOpen?: boolean;
}) {
  return <details id={id} open={defaultOpen} className={[styles.panel, className].filter(Boolean).join(" ")}>
    <summary className={styles.trigger}>
      <span className={styles.title}>{title}</span>
      <span className={styles.indicator} aria-hidden="true"><ChevronDown size={16}/></span>
    </summary>
    <div className={styles.body}>{children}</div>
  </details>;
}
