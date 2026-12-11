import { ArrowRight, UserRound } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import { aboutYouOptions, candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { AboutYouForm } from "@client/app/app/nicejobs/about-you-form";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";
import { ProfileSetting } from "./participant-profile";
import styles from "@client/app/app/nicejobs/participant-profile.module.css";

export async function AboutYouProfile({ userId, reviewHref, applicant }: {
  userId: string; reviewHref: string; applicant: ReturnType<typeof journeyProfile>["applicant"];
}) {
  let form;
  try {
    const value = await candidateAboutYou.read(userId);
    form = <AboutYouForm options={aboutYouOptions} initial={value} mode="PROFILE" />;
  } catch {
    form = <Feedback tone="danger">Your current situation could not be loaded. Please try again later.</Feedback>;
  }
  return <ProfileSetting id="about-you-profile-title" title="About you" icon={<UserRound size={20} />}>
    {form}
    <section className={styles.applicationDetails} aria-labelledby="application-details-title">
      <div className={styles.detailsHeader}>
        <h3 id="application-details-title">Application details</h3>
        <Link href={reviewHref} className={styles.review}>
          {applicant ? "Edit details" : "Add details"} <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
      {applicant ? <dl className={styles.facts}>
        <div><dt>Education</dt><dd>{applicant.education}</dd></div>
        <div><dt>Location</dt><dd>{applicant.location}</dd></div>
        <div><dt>Daily availability</dt><dd>{dailyAvailabilityLabel(applicant.minutes)}</dd></div>
        {applicant.experience && <div><dt>Relevant experience</dt><dd>{applicant.experience}</dd></div>}
      </dl> : <p className={styles.summary}>Include your education, location and daily availability. Experience is optional.</p>}
    </section>
  </ProfileSetting>;
}
