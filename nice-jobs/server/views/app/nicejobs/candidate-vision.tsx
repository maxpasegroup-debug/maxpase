import { LinkButton } from "@client/components/ui/link-button";
import { Card, CardBody, CardHeader } from "@client/components/ui/primitives";
import { participantLabels, participantPlanCopy } from "@client/lib/participant-language";
import type { ReactNode } from "react";
import { ArrowRight, Target, Sparkles } from "lucide-react";
import type { PersonalVision } from "@server/services/nicejobs/candidate-vision";
import { VisionForm } from "@client/app/app/nicejobs/vision-form";
import styles from "@client/app/app/nicejobs/candidate-vision.module.css";

export function CandidateVision({ vision, realm, base, language, children }: { children: ReactNode; language?: string; vision: PersonalVision | null; realm: "corporate" | "jobs"; base: string }) {
  const words = participantLabels(language), copy = participantPlanCopy(language);
  if (realm !== "jobs") return <section className={styles.board}><h1>{words.plan}</h1><p>Open your Nice Jobs account to manage your personal goal.</p></section>;
  return <div className={styles.board}>
    <header><h1>{words.plan}</h1><p>{copy.intro}</p></header>
    <div className={styles.layout}>
      <Card as="section" shadow="none" className={styles.card} aria-labelledby="vision-title">
        <CardHeader className={styles.head}><Target size={21}/><h2 id="vision-title">{copy.direction}</h2></CardHeader>
        <CardBody className={styles.body}><VisionForm language={language} initial={vision} /></CardBody>
      </Card>
      <aside>{children}<Card as="section" shadow="none" className={styles.card} aria-labelledby="tara-title">
        <CardHeader className={styles.head}><Sparkles size={20}/><h2 id="tara-title">Plan with TARA</h2></CardHeader>
        <CardBody className={styles.body}><p>TARA can help explain a published opportunity and prepare an application when assistance is configured for that application. It does not approve work, set pay or make decisions for you.</p>
        <p className={styles.note}>For a work goal or incentive, use the approved manager-reviewed workflow after activation.</p>
        <LinkButton variant="light" radius="full" href={`${base}?view=home`} endContent={<ArrowRight size={16}/>}>{words.today}</LinkButton></CardBody>
      </Card></aside>
    </div>
  </div>;
}
