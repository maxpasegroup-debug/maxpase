import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { Card } from "@client/components/ui/primitives";
import { Image } from "@client/components/ui/media";
import { Link } from "@client/components/ui/navigation";
import { ArrowLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./auth.module.css";

export type JobsAuthPaths = { home: string; login: string; signup: string };

export function JobsAuthBrand({ href }: { href: string }) {
  return <Link className={styles.brand} href={href} aria-label="NICEJOBS home">
    <NiceJobsLogo />
    <small>Career Hub by AIRA Skill City</small>
  </Link>;
}

export function JobsAuthShell({ paths, title, eyebrow, description, mode, sidebar = "photo", showNavigation = true, workspaceHref, children }: {
  paths: JobsAuthPaths;
  title: string;
  eyebrow: string;
  description: string;
  mode: "signup" | "login" | "reset" | "verify";
  sidebar?: "photo" | "illustration" | "badge" | "none";
  showNavigation?: boolean;
  workspaceHref?: string;
  children: ReactNode;
}) {
  const illustration = sidebar === "badge" ? "/images/nicejobs-welcome-pass-navy.svg"
    : sidebar === "illustration" ? "/images/nicejobs-profile-journey.svg" : undefined;
  return <main className={`${styles.page} ${sidebar === "none" ? styles.centered : ""} ${mode === "signup" ? styles.signupPage : ""} ${mode === "login" ? styles.loginPage : ""}`}>
    {sidebar !== "none" && <aside className={illustration ? `${styles.story} ${styles.profileStory} ${sidebar === "badge" ? styles.badgeStory : ""}` : styles.story} aria-label="Nice Jobs">
      {illustration ? <div className={styles.profileArt}>
        <Image src={illustration} alt="" fill sizes="(max-width: 850px) 34vw, 41vw" preload />
      </div> : <Image className={styles.storyImage} src="/images/nicejobs-cinematic-hero.webp" alt="" fill sizes="100vw" preload />}
      <div className={styles.storyContent}>
        <p>NICEJOBS · CAREER HUB</p>
        <h2>Your next step starts here.</h2>
        <span>Explore in-house opportunities, gain practical experience and grow through guided work.</span>
      </div>
    </aside>}
    <div className={styles.content}>
      {showNavigation && <header className={styles.header}>
        <JobsAuthBrand href={paths.home} />
        <nav aria-label="Account navigation">{workspaceHref ? <Link href={workspaceHref}>My workspace</Link> : <>
          <Link aria-current={mode === "login" ? "page" : undefined} href={paths.login}>Sign in</Link>
          <Link aria-current={mode === "signup" ? "page" : undefined} href={paths.signup}>Create account</Link>
        </>}</nav>
      </header>}
      <div className={styles.formWrap}>
        <Card as="div" shadow="none" className={styles.formContent} key={mode}>
          {mode === "login" && <Link className={styles.loginClose} href={paths.home} aria-label="Close sign in"><X size={19}/></Link>}
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h1>{title}</h1>
          <p className={styles.description}>{description}</p>
          {children}
        </Card>
      </div>
      <footer className={styles.footer}><Link href={paths.home}><ArrowLeft size={16} /> Back to Nice Jobs</Link><span>Nice Jobs / AIRA Skill City Private Limited</span></footer>
    </div>
  </main>;
}
