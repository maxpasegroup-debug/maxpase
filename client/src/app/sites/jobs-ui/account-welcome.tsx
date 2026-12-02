"use client";
import { LinkButton } from "@client/components/ui/link-button";
import { Feedback } from "@client/components/ui/feedback";
import { Image } from "@client/components/ui/media";

import { ArrowRight } from "lucide-react";
import styles from "./account-welcome.module.css";

export function AccountWelcome({ continueHref }: { continueHref: string }) {
  return (
    <main className={styles.page} aria-labelledby="welcome-title">
      <div className={styles.panel}>
        <Feedback tone="success" className={styles.status}>
          Your Nice Jobs account was created successfully.
        </Feedback>
        <div className={styles.message}>
          <h1 id="welcome-title" className={styles.title}>Welcome to <strong>NICEJOBS!</strong></h1>
        </div>
        <div className={styles.actions}>
          <LinkButton href={continueHref} radius="full" className={styles.continueButton}
            endContent={<ArrowRight size={20} aria-hidden="true" />}>
            Continue
          </LinkButton>
        </div>
      </div>
      <div className={styles.art} aria-hidden="true">
        <Image src="/images/nicejobs-welcome-doorway.webp" alt="" fill preload
          sizes="(max-width: 700px) 100vw, 47vw" />
      </div>
    </main>
  );
}
