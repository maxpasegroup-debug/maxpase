"use client";

import { useSearchParams } from "next/navigation";
import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import { PendingIntroduction } from "../../../jobs-ui/account-drawer";
import styles from "../../../jobs-ui/account.module.css";

export default function LoadingSignup() {
  if (useSearchParams()?.get("intro") === "1") return <PendingIntroduction />;
  return <div className={styles.drawerLoading}><ResponseSkeleton label="Loading signup…" /></div>;
}
