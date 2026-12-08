"use client";

import { PageRecovery } from "@client/components/ui/page-recovery";

export default function AdminPageError() {
  return <PageRecovery title="This workspace couldn’t load" message="Refresh the page to load your admin workspace."/>;
}
