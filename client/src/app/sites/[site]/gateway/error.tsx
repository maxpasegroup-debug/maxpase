"use client";

import { PageRecovery } from "@client/components/ui/page-recovery";

export default function GatewayError({ retry }: { retry: () => void }) {
  return <PageRecovery title="Your workspace couldn’t load" message="Try again to load your workspace." actionLabel="Try again" onRetry={retry}/>;
}
