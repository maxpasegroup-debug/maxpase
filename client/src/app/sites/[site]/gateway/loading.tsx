"use client";

import { useParams, useSearchParams } from "next/navigation";
import { OpportunitiesSkeleton } from "@client/components/ui/loading-skeleton";
import { WorkspaceLoading } from "@client/components/ui/workspace-loading";
import { isGatewayRecordView } from "@client/lib/gateway-records";
import styles from "@client/app/app/nicejobs/gateway-records.module.css";

export default function Loading() {
  const view = useSearchParams()?.get("view");
  const site = useParams()?.site;
  if (site === "jobs" && isGatewayRecordView(view)) {
    return <main className={styles.page}><OpportunitiesSkeleton label={"Loading " + view} branded /></main>;
  }
  return <WorkspaceLoading label="Loading your workspace" />;
}
