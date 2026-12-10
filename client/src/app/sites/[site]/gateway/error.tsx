"use client";

import { useParams, useSearchParams } from "next/navigation";
import { PageRecovery } from "@client/components/ui/page-recovery";
import { gatewayRecordLabels, isGatewayRecordView } from "@client/lib/gateway-records";

export default function GatewayError({ retry }: { retry: () => void }) {
  const view = useSearchParams()?.get("view");
  const site = useParams()?.site;
  if (site === "jobs" && isGatewayRecordView(view)) {
    return <PageRecovery title={gatewayRecordLabels[view] + " couldn’t load"} message="Try again to load this page with your current filters." actionLabel="Try again" onRetry={retry}/>;
  }
  return <PageRecovery title="Your workspace couldn’t load" message="Try again to load your workspace." actionLabel="Try again" onRetry={retry}/>;
}
