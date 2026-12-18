import { ArrowRight, BookOpen, Route } from "lucide-react";
import { Disclosure } from "@client/components/ui/disclosure";
import { LinkButton } from "@client/components/ui/link-button";
import { Link } from "@client/components/ui/navigation";
import { ProfileSetting } from "./participant-profile";
import styles from "@client/app/app/nicejobs/participant-profile.module.css";

const journey = [
  {
    title: "Your job levels",
    description: "Each unlocked level is a job. Open it to review the job details and start your lessons.",
    view: "journey-map", link: "Your Levels"
  },
  {
    title: "Leads and marketing",
    description: "Use the Marketing Kit in each job to share approved materials. Add interested learners to My Leads and schedule follow-ups.",
    view: "journey-map", link: "Choose a job level"
  },
  {
    title: "Your 30-day plan",
    description: "Choose an earning goal and the time you can commit each day. Use your plan to see what to practise each day and which milestones to work toward each week.",
    view: "vision", link: "My plan"
  },
  {
    title: "Daily learning and work",
    description: "Choose your job to find its lessons, practice tasks and resources. Open a task to submit your work or read feedback.",
    view: "journey-map", link: "Open levels"
  },
  {
    title: "Earnings and your 30-day review",
    description: "Admissions count after enrolment and fee verification. Track pending incentives, approved amounts and payments in Earnings. At your 30-day review, discuss whether to continue, ask for coaching or leave the programme.",
    view: "worker-wallet", link: "Progress and earnings"
  }
] as const;

export function ProfileProjectOverview({ base }: { base: string }) {
  return <ProfileSetting id="profile-project-title" title="Your NICEJOBS journey" icon={<Route size={20} />}>
    <p className={styles.summary}>Open a level to see your job details and lessons. Review the earning rules to see which verified results qualify for incentives.</p>
    <LinkButton href={base + "?view=home"} className={styles.nextAction} radius="sm" color="primary"
      startContent={<BookOpen size={16} aria-hidden="true" />} endContent={<ArrowRight size={16} aria-hidden="true" />}>
      See today’s next step
    </LinkButton>
    <Disclosure title="How the programme works">
      <ol className={styles.journey}>{journey.map(stage => <li key={stage.title}>
        <h3>{stage.title}</h3>
        <p>{stage.description}</p>
        <Link href={base + "?view=" + stage.view} className={styles.review}>{stage.link}<ArrowRight size={14} aria-hidden="true" /></Link>
      </li>)}</ol>
    </Disclosure>
  </ProfileSetting>;
}
