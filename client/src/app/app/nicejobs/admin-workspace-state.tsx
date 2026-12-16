"use client";

import { Component, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { PageRecovery } from "@client/components/ui/page-recovery";
import { LoadingDoor } from "@client/components/ui/loading-door";
import styles from "./admin-workspace-state.module.css";

export function AdminWorkspaceLoading() {
  return <div className={styles.loading} role="status" aria-live="polite">
    <span className={styles.srOnly}>Loading admin workspace</span>
    <div className={styles.preview} aria-hidden="true">
      <div className={styles.loadingHeader}><LoadingDoor /><div className={styles.heading}><i/><i/></div></div>
      <div className={styles.tiles}>{[0, 1, 2, 3].map(key => <i key={key}/>)}</div>
      <div className={styles.table}>{[0, 1, 2, 3].map(key => <i key={key}/>)}</div>
    </div>
  </div>;
}

export function AdminWorkspaceNotice({ title, message, href, action }: {
  title: string; message: string; href: string; action: string;
}) {
  return <PageRecovery headingId="admin-workspace-notice" title={title} message={message} href={href} actionLabel={action}/>;
}

export class AdminWorkspaceBoundary extends Component<{ title: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(error: unknown) {
    unstable_rethrow(error);
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <PageRecovery inline id="nicejobs-control-content" headingId="admin-section-error"
      title={this.props.title + " couldn’t load"} message="Try again to load this section, or choose another workspace from the sidebar."
      actionLabel="Try again"/>;
  }
}
