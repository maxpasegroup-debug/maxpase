"use client";

import { useId, useTransition } from "react";
import { ArrowRight, CircleAlert, RefreshCw } from "lucide-react";
import { Link } from "./navigation";
import { Button } from "./primitives";
import styles from "./page-recovery.module.css";

type Props = {
  title: string;
  message: string;
  actionLabel?: string;
  onRetry?: () => void;
  href?: string;
  inline?: boolean;
  id?: string;
  headingId?: string;
};

export function PageRecovery({ title, message, actionLabel = "Refresh page", onRetry, href, inline, id, headingId }: Props) {
  const generatedId = useId();
  const [pending, startTransition] = useTransition();
  const Container = inline ? "section" : "main";
  return <Container id={id} tabIndex={id ? -1 : undefined} aria-labelledby={headingId ?? generatedId}
    className={styles.stage} data-inline={inline || undefined}>
    <div className={styles.card}>
      <div role="alert" className={styles.message}>
        <span className={styles.symbol} aria-hidden="true"><CircleAlert size={26} strokeWidth={1.8}/></span>
        <h1 id={headingId ?? generatedId}>{title}</h1>
        <p>{message}</p>
      </div>
      {href ? <Link href={href} prefetch={false} className={styles.action}>{actionLabel}<ArrowRight size={17} aria-hidden="true"/></Link>
        : <Button type="button" variant="solid" className={styles.action} aria-busy={pending} isDisabled={pending}
          onPress={() => onRetry ? startTransition(onRetry) : window.location.reload()}>
          <RefreshCw size={17} aria-hidden="true"/>{pending ? "Retrying…" : actionLabel}
        </Button>}
    </div>
  </Container>;
}
