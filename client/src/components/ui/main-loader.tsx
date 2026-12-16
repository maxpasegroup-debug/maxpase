"use client";

import { LoadingDoor } from "./loading-door";
import type { PointerEvent } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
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
  const segments = useSelectedLayoutSegments();
  return <div className={styles.loader} role="status"
    onPointerMove={steer} onPointerDown={steer} onPointerLeave={release}
    onPointerCancel={release} onPointerUp={event => { if (event.pointerType !== "mouse") release(event); }}>
    <LoadingDoor themed={segments?.includes("gateway")} />
    <span className={styles.caption}>{label}…</span>
  </div>;
}
