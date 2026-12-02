import { Image } from "@client/components/ui/media";
import { LinkButton } from "@client/components/ui/link-button";
import { Card, CardBody } from "@client/components/ui/primitives";
import { ArrowRight, BookOpenCheck, Wallet } from "lucide-react";
import styles from "@client/app/app/nicejobs/candidate-space.module.css";

type Action = { href: string; label: string };

export function ParticipantSectionIntro({ kind, title, message, actions }: {
  kind: "learn" | "earnings"; title: string; message: string; actions: Action[];
}) {
  const Icon = kind === "learn" ? BookOpenCheck : Wallet;
  return <div className={styles.space}>
    <header className={styles.heading}><h1>{title}</h1></header>
    <Card as="section" shadow="none" className={styles.introCard}>
      <CardBody className={styles.introContent}>
        <span className={styles.icon}><Icon size={23} aria-hidden="true" /></span>
        <p>{message}</p>
        <div className={styles.introActions}>{actions.map(({ href, label }, i) =>
          <LinkButton key={href} href={href} variant={i === 0 ? "solid" : "flat"} radius="full"
            className={i === 0 ? styles.introPrimary : styles.panelAction} endContent={<ArrowRight size={15} />}>{label}</LinkButton>)}</div>
      </CardBody>
      <div className={styles.sectionPhoto}>
        <Image alt="" fill src={kind === "learn" ? "/images/nicejobs-guided-practice.webp" : "/images/group-workspace.webp"}
          sizes="(max-width: 680px) 100vw, 40vw" />
      </div>
    </Card>
  </div>;
}
