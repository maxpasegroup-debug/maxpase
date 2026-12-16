"use client";
import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { Button, Card } from "@client/components/ui/primitives";
import { MotionPanel } from "@client/components/ui/view-motion";
import { Image } from "@client/components/ui/media";
import { Link } from "@client/components/ui/navigation";
import { useRegistrationWorkflow } from "./registration-workflow";
import { useAccountDrawerDismiss } from "./account-drawer";
import { ArrowUpLeft, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { JobsAuthPaths } from "./auth-shell";
import styles from "./account.module.css";

export type { JobsAuthPaths } from "./auth-shell";

const accountArtwork = {
  admin: null,
  signup: { src: "/images/nicejobs-guided-practice.webp", className: styles.signupImage },
  login: { src: "/images/nicejobs-cinematic-hero.webp", className: styles.loginImage },
  reset: null,
  verify: { src: "/images/nicejobs-cinematic-hero.webp", className: styles.loginImage },
};

export function AccountLayout({ paths, title, description, mode, recovery = false, focusOnMount = false, children }: {
  paths: JobsAuthPaths;
  title: string;
  description: string;
  mode: keyof typeof accountArtwork;
  recovery?: boolean;
  focusOnMount?: boolean;
  children: ReactNode;
}) {
  const dismiss = useAccountDrawerDismiss();
  const embedded = useRegistrationWorkflow();
  const heading = useRef<HTMLHeadingElement>(null);
  const previousTitle = useRef<string | null>(focusOnMount ? null : title);
  useEffect(() => {
    if ((embedded || recovery) && title !== previousTitle.current) heading.current?.focus();
    previousTitle.current = title;
  }, [embedded, recovery, title]);
  if (embedded) return <section className={styles.signupPanel}><h3 ref={heading} tabIndex={-1}>{title}</h3><p className={styles.description}>{description}</p>{children}</section>;
  const Container = dismiss ? "div" : "main";
  const base = paths.home.replace(/\/$/, "");
  const artwork = accountArtwork[mode];
  return <Container data-recovery={recovery || undefined} data-admin-login={mode === "admin" || undefined} className={dismiss ? `${styles.page} ${styles.drawerPage}` : styles.page}>
    <div className={styles.content}>
      <header className={styles.header}>
        <Link className={styles.brand} href={paths.home} aria-label="Nice Jobs home">
          <NiceJobsLogo themed={mode === "admin"} />
        </Link>
        {dismiss
          ? <Button isIconOnly type="button" variant="light" className={styles.drawerClose} aria-label="Close account drawer" onPress={dismiss}><X size={20} aria-hidden="true" /></Button>
          : <Link className={styles.home} href={paths.home}><ArrowUpLeft size={16} aria-hidden="true" /> Home</Link>}
      </header>
      <MotionPanel className={styles.formWrap} view={title}>
        <Card as="section" shadow="none" className={styles.formContent} aria-labelledby="account-title">
          <h1 id="account-title" ref={heading} tabIndex={recovery ? -1 : undefined}>{title}</h1>
          <p className={styles.description}>{description}</p>
          {children}
        </Card>
      </MotionPanel>
      <footer className={styles.footer}>
        <span>AIRA Skill City</span>
        <nav aria-label="Account links">{dismiss && <Link href={paths.home} scroll={false} replace>Home</Link>}<Link href={base + "/terms"}>Terms</Link><Link href={base + "/privacy"}>Privacy</Link></nav>
      </footer>
    </div>
    {!dismiss && artwork && <aside className={styles.photo} aria-hidden="true">
      <Image src={artwork.src} className={artwork.className}
        alt="" fill sizes="(max-width: 760px) 0px, 47vw" />
    </aside>}
  </Container>;
}
