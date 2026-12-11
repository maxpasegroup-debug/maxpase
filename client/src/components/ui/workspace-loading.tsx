"use client";

import { useSearchParams } from "next/navigation";
import { DashboardHeaderSkeleton, ProfileSkeleton, WorkspaceSkeleton } from "./loading-skeleton";

export function WorkspaceLoading({ label }: { label: string }) {
  const view = useSearchParams()?.get("view");
  if (view !== "worker-profile") return <main><WorkspaceSkeleton label={label}/></main>;
  return <div className="nj-dashboard nj-dashboard-unified">
    <DashboardHeaderSkeleton />
    <main className="nj-dashboard-content"><ProfileSkeleton /></main>
  </div>;
}
