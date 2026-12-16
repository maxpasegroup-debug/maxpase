import { UserRound } from "lucide-react";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";
import { ProfileSetting } from "./participant-profile";
import styles from "@client/app/app/nicejobs/participant-profile.module.css";

export function AboutYouProfile({ applicant }: {
  applicant: ReturnType<typeof journeyProfile>["applicant"];
}) {
  return <ProfileSetting id="about-you-profile-title" title="About you" icon={<UserRound size={20} />}>
    {applicant ? <dl className={styles.facts} aria-label="Profile overview">
      <div><dt>Age</dt><dd>{applicant.age}</dd></div>
      <div><dt>Education</dt><dd>{applicant.education}</dd></div>
      <div><dt>Location</dt><dd>{applicant.location}</dd></div>
      <div><dt>Daily availability</dt><dd>{dailyAvailabilityLabel(applicant.minutes)}</dd></div>
      {applicant.experience && <div><dt>Relevant experience</dt><dd>{applicant.experience}</dd></div>}
    </dl> : <p className={styles.summary}>You haven’t added your application details yet. You can add them in Personal details.</p>}
  </ProfileSetting>;
}
