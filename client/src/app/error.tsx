"use client";

import { PageRecovery } from "@client/components/ui/page-recovery";
import { useSyncExternalStore } from "react";
import { AdminThemeProvider } from "@client/app/app/nicejobs/admin-theme";
import { jobsWorkspaceForPath } from "@server/services/portals/jobs-workspace";

const subscribe = () => () => {};
function recoveryTheme() {
  if (jobsWorkspaceForPath(window.location.pathname) !== "admin") return null;
  return document.cookie.match(/(?:^|;\s*)nicejobs\.admin\.theme=(dark|light)(?:;|$)/)?.[1] ?? "admin";
}

export default function PageError() {
  const theme = useSyncExternalStore(subscribe, recoveryTheme, () => null);
  if (theme) {
    return <AdminThemeProvider savedTheme={theme === "admin" ? undefined : theme}>
      <PageRecovery title="This workspace couldn’t load" message="Refresh the page to load your admin workspace."/>
    </AdminThemeProvider>;
  }
  return <PageRecovery title="This page couldn’t load" message="Refresh the page to load the latest information."/>;
}
