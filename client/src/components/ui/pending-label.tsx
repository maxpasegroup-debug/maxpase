"use client";

import { Spinner } from "@heroui/spinner";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import styles from "./loading-skeleton.module.css";

export function PendingLabel({ children }: { children?: ReactNode }) {
  return <span className={styles.pending}>
    <Spinner variant="simple" size="sm" color="current" aria-hidden="true" />{children}
  </span>;
}

// Each submit button observes its own form, even when several forms share an action.
export function FormPendingLabel({ children, operation, pendingText }: { children: ReactNode; operation?: string; pendingText?: string }) {
  const { pending, data } = useFormStatus();
  return pending && (!operation || data?.get("operation") === operation)
    ? <PendingLabel>{pendingText ?? children}</PendingLabel> : <>{children}</>;
}
