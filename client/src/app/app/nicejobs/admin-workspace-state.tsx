"use client";

import { Component, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import styles from "./admin-workspace-state.module.css";

export function AdminWorkspaceLoading() {
  return <div className={styles.loading} role="status" aria-live="polite">
    <span className={styles.srOnly}>Loading admin workspace</span>
    <div className={styles.preview} aria-hidden="true">
      <div className={styles.heading}><i/><i/></div>
      <div className={styles.tiles}>{[0, 1, 2, 3].map(key => <i key={key}/>)}</div>
      <div className={styles.table}>{[0, 1, 2, 3].map(key => <i key={key}/>)}</div>
    </div>
  </div>;
}

export function AdminWorkspaceNotice({ title, message, href, action }: {
  title: string; message: string; href: string; action: string;
}) {
  return <section className={styles.notice} aria-labelledby="admin-workspace-notice">
    <CircleAlert size={26} aria-hidden="true"/>
    <h1 id="admin-workspace-notice">{title}</h1>
    <p>{message}</p>
    <Link href={href} prefetch={false}>{action}</Link>
  </section>;
}

export class AdminWorkspaceBoundary extends Component<{ title: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(error: unknown) {
    unstable_rethrow(error);
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section id="nicejobs-control-content" tabIndex={-1} role="alert" aria-labelledby="admin-section-error" className={styles.notice}>
      <CircleAlert size={26} aria-hidden="true"/>
      <h1 id="admin-section-error">{this.props.title} is temporarily unavailable</h1>
      <p>Try loading this section again or open another workspace from the sidebar.</p>
      <Button color="primary" type="button" onPress={() => window.location.reload()}>Try again</Button>
    </section>;
  }
}
