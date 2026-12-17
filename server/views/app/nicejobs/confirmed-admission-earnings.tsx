import { GraduationCap } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { readConfirmedAdmissionEarnings, formatOverviewMoney } from "@server/services/nicejobs/overview-progress";
import { ProfileSetting } from "./participant-profile";
import styles from "@client/app/app/nicejobs/admission-tracker.module.css";

export async function ConfirmedAdmissionEarnings({ userId, base, linkWallet = false }: { userId: string; base: string; linkWallet?: boolean }) {
  const { data } = await dashboardRead(() => readConfirmedAdmissionEarnings(userId));
  return <ProfileSetting id="admission-incentives" title="Admission incentives" icon={<GraduationCap size={20}/>}>
    {data ? <><dl className={styles.creditFacts}>
      <div><dt>Confirmed admissions</dt><dd>{data.admissions}</dd></div>
      <div><dt>Total credited</dt><dd>{formatOverviewMoney(data.amountMinor)}</dd></div>
    </dl>{!data.admissions && <p>Your incentive appears here when an admin confirms an enrolment in the Admission Tracker.</p>}</>
      : <Feedback>Admission earnings could not be loaded. Try again shortly.</Feedback>}
    {linkWallet && <Link href={base + "?view=worker-wallet"}>View wallet transactions</Link>}
  </ProfileSetting>;
}
