import { ArrowRight } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { LinkButton } from "@client/components/ui/link-button";
import styles from "@client/app/app/nicejobs/overview-journey.module.css";

export function JourneyHeading({ base, levelNumber, name, status, actionLabel, actionHref }: {
  base: string; levelNumber: number; name: string; status: string; actionLabel: string; actionHref: string;
}) {
  return <header className={styles.heading}><h1>My Journey</h1>
    <div className={styles.currentLevel}>
      <div><p>Level {levelNumber} · {status}</p><h2>{name}</h2></div>
      <LinkButton className={styles.primary} href={actionHref} endContent={<ArrowRight size={16} aria-hidden="true"/>}>{actionLabel}</LinkButton>
    </div>
    <nav className={styles.journeyLinks} aria-label="Journey actions">
      <Link href={base + "?view=missions"}>My missions</Link><Link href={base + "?view=home"}>Back to Today</Link>
    </nav>
  </header>;
}
