"use client";

import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import type { PointerEvent } from "react";
import styles from "./app-motion.module.css";

function steer(event: PointerEvent<HTMLDivElement>) {
  const { currentTarget, clientX, clientY } = event;
  const bounds = currentTarget.getBoundingClientRect();
  const x = (clientX - bounds.left) / bounds.width - 0.5;
  const y = (clientY - bounds.top) / bounds.height - 0.5;
  currentTarget.style.setProperty("--steer", (x * 48 - y * 16) + "deg");
}

function release(event: PointerEvent<HTMLDivElement>) {
  event.currentTarget.style.removeProperty("--steer");
}

export function MainLoader({ label = "Loading" }: { label?: string }) {
  return <div className={styles.loader} role="status"
    onPointerMove={steer} onPointerDown={steer} onPointerLeave={release}
    onPointerCancel={release} onPointerUp={event => { if (event.pointerType !== "mouse") release(event); }}>
    <div className={styles.compass} aria-hidden="true">
      <span className={styles.north}>N</span>
      <span className={styles.bearing}><span className={styles.needle} /></span>
    </div>
    <NiceJobsLogo alt="" />
    <span className={styles.caption}>{label}…</span>
  </div>;
}
