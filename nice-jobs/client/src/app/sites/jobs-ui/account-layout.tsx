"use client";
import { Button, Card } from "@client/components/ui/primitives";
import { MotionPanel } from "@client/components/ui/view-motion";
import { Image } from "@client/components/ui/media";
import { Link } from "@client/components/ui/navigation";
import { useAccountDrawerDismiss } from "./account-drawer";
import { ArrowUpLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import type { JobsAuthPaths } from "./auth-shell";
import styles from "./account.module.css";

export type { JobsAuthPaths } from "./auth-shell";

export function AccountLayout({ paths, title, description, mode, children }: {
  paths: JobsAuthPaths;
  title: string;
  description: string;
  mode: "signup" | "login" | "reset" | "verify";
  children: ReactNode;
}) {
  const dismiss = useAccountDrawerDismiss();
  const Container = dismiss ? "div" : "main";
  const base = paths.home.replace(/\/$/, "");
  return <Container className={dismiss ? `${styles.page} ${styles.drawerPage}` : styles.page}>
    <div className={styles.content}>
      <header className={styles.header}>
        <Link className={styles.brand} href={paths.home} aria-label="Nice Jobs home">
          <span className={styles.brandMark} aria-hidden="true">N</span>
          NICEJOBS
        </Link>
        {dismiss
          ? <Button isIconOnly type="button" variant="light" className={styles.drawerClose} aria-label="Close account drawer" onPress={dismiss}><X size={20} aria-hidden="true" /></Button>
          : <Link className={styles.home} href={paths.home}><ArrowUpLeft size={16} aria-hidden="true" /> Home</Link>}
      </header>
      <MotionPanel className={styles.formWrap} view={title}>
        <Card as="section" shadow="none" className={styles.formContent} aria-labelledby="account-title">
          <h1 id="account-title">{title}</h1>
          <p className={styles.description}>{description}</p>
          {children}
        </Card>
      </MotionPanel>
      <footer className={styles.footer}>
        <span>AIRA Skill City</span>
        <nav aria-label="Account links">{dismiss && <Link href={paths.home} scroll={false} replace>Home</Link>}<Link href={base + "/terms"}>Terms</Link><Link href={base + "/privacy"}>Privacy</Link></nav>
      </footer>
    </div>
    {!dismiss && <aside className={styles.photo} aria-hidden="true">
      <Image src={mode === "signup" ? "/images/nicejobs-guided-practice.webp" : "/images/nicejobs-cinematic-hero.webp"}
        alt="" fill sizes="(max-width: 760px) 0px, 47vw" className={mode === "signup" ? styles.signupImage : styles.loginImage} />
    </aside>}
  </Container>;
}
