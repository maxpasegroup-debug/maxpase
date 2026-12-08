"use client";

import { PageRecovery } from "@client/components/ui/page-recovery";

export default function ErrorView({ retry }: { retry: () => void }) {
  return <PageRecovery title="NICEJOBS couldn’t load" message="Reload your workspace and check the latest status before repeating an action." actionLabel="Try again" onRetry={retry}/>;
}
