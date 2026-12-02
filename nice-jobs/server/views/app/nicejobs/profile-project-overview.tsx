import { ArrowRight, BookOpen, Route } from "lucide-react";
import { Disclosure } from "@client/components/ui/disclosure";
import { LinkButton } from "@client/components/ui/link-button";
import { Link } from "@client/components/ui/navigation";
import { ProfileSetting } from "./participant-profile";
import styles from "@client/app/app/nicejobs/participant-profile.module.css";

const journey = [
  {
    title: "Introduction and application",
    description: "Listen to the introduction in English, Malayalam, Hindi, Tamil or Kannada. Complete your application and verify your account. Check My applications for a decision or a request for more information.",
    view: "my-applications", link: "My applications"
  },
  {
    title: "Opportunities and offers",
    description: "Academic Advisors support PBA admissions at AIRA Startup Skool. Defence Career Mentors guide learners exploring defence careers. Check the listing for eligibility and incentive terms. If you receive an offer, review the responsibilities and download the PDF.",
    view: "opportunities", link: "Browse published opportunities"
  },
  {
    title: "Your 30-day plan",
    description: "Choose an earning goal and the time you can commit each day. Once you accept an opportunity, use your plan to see what to practise each day and which milestones to work toward each week.",
    view: "vision", link: "My plan"
  },
  {
    title: "Daily learning and work",
    description: "Open Today for your next task. Use the assigned lesson, script or resource to practise, carry out the approved activity and submit evidence. Your reviewer’s feedback guides the next step.",
    view: "my-onboarding", link: "My learning"
  },
  {
    title: "Earnings and your 30-day review",
    description: "Admissions count after enrolment and fee verification. Track pending incentives, approved amounts and payments in Earnings. At your 30-day review, discuss whether to continue, ask for coaching or leave the programme.",
    view: "worker-wallet", link: "Progress and earnings"
  }
] as const;

export function ProfileProjectOverview({ base }: { base: string }) {
  return <ProfileSetting id="profile-project-title" title="Your NICEJOBS journey" icon={<Route size={20} />}>
    <p className={styles.summary}>Learn a role, practise the skills and put them to work on assigned tasks. Your offer explains which verified results qualify for incentives.</p>
    <LinkButton href={base + "?view=home"} className={styles.nextAction} radius="sm" color="primary"
      startContent={<BookOpen size={16} aria-hidden="true" />} endContent={<ArrowRight size={16} aria-hidden="true" />}>
      See today’s next step
    </LinkButton>
    <Disclosure title="How the programme works" className={styles.details}>
      <ol className={styles.journey}>{journey.map(stage => <li key={stage.view}>
        <h3>{stage.title}</h3>
        <p>{stage.description}</p>
        <Link href={base + "?view=" + stage.view} className={styles.review}>{stage.link}<ArrowRight size={14} aria-hidden="true" /></Link>
      </li>)}</ol>
    </Disclosure>
  </ProfileSetting>;
}
