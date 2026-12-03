import { ArrowRight, Check } from "lucide-react";
import { LinkButton } from "@client/components/ui/link-button";
import { Image } from "@client/components/ui/media";
import { JobsAuthBrand } from "./auth-shell";
import styles from "./account-welcome.module.css";

export function AccountWelcome({ homeHref, continueHref }: { homeHref: string; continueHref: string }) {
  return (
    <main className={styles.page} aria-labelledby="welcome-title">
      <div className={styles.frame}>
        <header className={styles.masthead}><JobsAuthBrand href={homeHref} /></header>
        <div className={styles.spread}>
          <div className={styles.copy}>
            <p className={styles.status}><Check size={16} strokeWidth={3} aria-hidden="true" />Account created</p>
            <h1 id="welcome-title" className={styles.title}>Welcome to <span>Nice Jobs.</span></h1>
            <p className={styles.intro}>Tell us a little about yourself to start building your Nice Jobs profile.</p>
            <LinkButton href={continueHref} color="primary" className={styles.action}
              endContent={<ArrowRight size={19} aria-hidden="true" />}>Set up my profile</LinkButton>
          </div>
          <div className={styles.art} aria-hidden="true">
            <Image src="/images/nicejobs-welcome-pass-navy.svg" alt="" width={680} height={600} preload />
          </div>
        </div>
      </div>
    </main>
  );
}
