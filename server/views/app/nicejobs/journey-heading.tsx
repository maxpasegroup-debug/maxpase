import { ArrowRight, Flag } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import styles from "@client/app/app/nicejobs/overview-journey.module.css";

export function JourneyHeading({ base, levelNumber, levelCount, name, status, actionLabel, actionHref }: {
  base: string; levelNumber: number; levelCount: number; name: string; status: string; actionLabel: string; actionHref: string;
}) {
  return <header className={styles.heading}><h1>My Journey</h1>
    <section className={styles.currentLevel} aria-label={`Level ${levelNumber} · ${status}`}>
      <div className={styles.levelMarker}>
        <span className={styles.markerLabel}><Flag size={14} aria-hidden="true"/>Level</span>
        <div className={styles.levelPosition}><strong>{levelNumber}</strong> <span>of {levelCount}</span></div>
      </div>
      <div className={styles.levelSummary}>
        <span className={styles.levelState} data-status={status}>{status}</span>
        <h2>{name}</h2>
      </div>
      <LinkButton className={styles.primary} href={actionHref} endContent={<ArrowRight size={16} aria-hidden="true"/>}>{actionLabel}</LinkButton>
    </section>
    <nav className={styles.journeyLinks} aria-label="Journey actions">
      <Link href={base + "?view=missions"}>My missions</Link><Link href={base + "?view=home"}>Back to Today</Link>
    </nav>
  </header>;
}
