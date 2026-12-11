import { ArrowRight, Target } from "lucide-react";
import { Feedback } from "@client/components/ui/feedback";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { MonthlyTargetForm } from "@client/app/app/nicejobs/monthly-target-form";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import { Link } from "@client/components/ui/navigation";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";
import styles from "@client/app/app/nicejobs/participant-profile.module.css";
import { ProfileSetting } from "./participant-profile";

export async function MonthlyTargetProfile({ userId, journey, planHref }: {
  userId: string; journey: ReturnType<typeof journeyProfile>; planHref: string;
}) {
  let form;
  try {
    const value = await candidateAboutYou.readMonthlyEarningTarget(userId);
    form = <MonthlyTargetForm initial={value} mode="PROFILE" />;
  } catch {
    form = <div id="nicejobs-monthly-target" tabIndex={-1}>
      <Feedback tone="danger">Your earning target could not be loaded. Please try again later.</Feedback>
    </div>;
  }
  const commitment = journey.preferences ?? journey.plan;
  return <ProfileSetting id="monthly-target-profile-title" title="Monthly earning target" icon={<Target size={20} />}
    action={<Link href={planHref} aria-label="View my plan" className={styles.planLink}>Plan <ArrowRight size={14} aria-hidden="true" /></Link>}>
    {form}
    {commitment && <dl className={styles.facts}>
      <div><dt>Why I want to earn</dt><dd>{commitment.reason}</dd></div>
      <div><dt>Planned time</dt><dd>{dailyAvailabilityLabel(commitment.minutes)}</dd></div>
      {journey.plan && <div><dt>Planned opportunity</dt><dd>{journey.plan.title}</dd></div>}
    </dl>}
  </ProfileSetting>;
}
