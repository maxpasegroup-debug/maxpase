"use client";

import { useSearchParams } from "next/navigation";
import { MainLoader } from "./main-loader";
import { DashboardHeaderSkeleton, ProfileSkeleton } from "./loading-skeleton";

export function WorkspaceLoading({ label }: { label: string }) {
  const view = useSearchParams()?.get("view");
  if (view !== "worker-profile") return <MainLoader label={label} />;
  return <div className="nj-dashboard nj-dashboard-unified">
    <DashboardHeaderSkeleton />
    <main className="nj-dashboard-content"><ProfileSkeleton /></main>
  </div>;
}
