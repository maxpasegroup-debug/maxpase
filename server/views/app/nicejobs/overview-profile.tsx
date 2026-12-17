import { ConfirmedAdmissionEarnings } from "./confirmed-admission-earnings";
import { GraduationCap, KeyRound, Languages, Landmark, Pencil, Target, UserRound } from "lucide-react";
import { redirect } from "next/navigation";
import { ParticipantAccountForm } from "@client/app/app/nicejobs/participant-account-form";
import { ParticipantPayoutEditor } from "@client/app/app/nicejobs/participant-payout-editor";
import { ProfileSituation } from "@client/app/app/nicejobs/profile-situation";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Feedback } from "@client/components/ui/feedback";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { Link } from "@client/components/ui/navigation";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { aboutYouOptions, candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { participantPayoutDetails } from "@server/services/nicejobs/participant-payout-details";
import { readPublicIntroCatalog } from "@server/services/nicejobs/public-catalog";
import { AboutYouProfile } from "./about-you-profile";
import { AccountOverview, type ProfileGroup } from "./account-overview";
import { MonthlyTargetProfile } from "./monthly-target-profile";
import type { OverviewPageProps } from "./overview-types";
import { ProfileSetting } from "./participant-profile";
import accountStyles from "@client/app/app/nicejobs/overview-account.module.css";
import profileStyles from "@client/app/app/nicejobs/participant-profile.module.css";

async function CurrentSituation({ userId }: { userId: string }) {
  const result = await dashboardRead(() => candidateAboutYou.read(userId));
  return result.status === "AVAILABLE"
    ? <ProfileSituation current={result.data} options={aboutYouOptions}/>
    : <Feedback tone="danger">Your current situation could not be loaded. Please try again later.</Feedback>;
}

async function IntroductionLanguage({ current, realm }: { current: string; realm: OverviewPageProps["realm"] }) {
  const catalog = await dashboardRead(() => readPublicIntroCatalog(process.env.NODE_ENV === "development"));
  return <ProfileSetting id="profile-language" title="Introduction language" icon={<Languages size={20}/>}>
    {catalog.data?.items.length
      ? <ParticipantAccountForm type="language" realm={realm} label="Save language">
          <ChoiceField name="language" label="Introduction recording language" defaultValue={current}
            required options={catalog.data.items.map(item => ({ label: item.languageName, value: item.languageCode }))}/>
        </ParticipantAccountForm>
      : <Feedback>Recording preferences are temporarily unavailable.</Feedback>}
  </ProfileSetting>;
}

async function PayoutSettings({ base, realm, userId }: Pick<OverviewPageProps, "base" | "realm" | "userId">) {
  const payout = realm === "jobs" ? await dashboardRead(() => participantPayoutDetails.read(userId)) : null;
  return <ProfileSetting id="bank-payout-setting" title="Bank and payout details" icon={<Landmark size={20}/>}>
    {payout === null
      ? <p>Review your recorded payouts in your wallet. To change your payment details, contact support.</p>
      : payout.status === "AVAILABLE"
        ? <ParticipantPayoutEditor details={payout.data}/>
        : <Feedback tone="warning">{payout.status === "UNAUTHORIZED"
          ? "Bank details are unavailable for this account."
          : "Bank details could not be loaded. Please try again later."}</Feedback>}
    <div className={accountStyles.bankLinks}>
      <Link href={base + "?view=worker-payouts"}>Payout records</Link>
      <Link href={base + "?view=worker-help" + (realm === "jobs" ? "&topic=payout#support-topic" : "&topic=request")}>{realm === "jobs" ? "Payout support" : "Contact support"}</Link>
    </div>
  </ProfileSetting>;
}

export function OverviewProfile({ base, context, worker, userId, query, realm }: OverviewPageProps) {
  const { account } = context;
  const href = (view: string) => base + "?view=" + view;
  if (query.section === "activity") redirect(href("my-applications"));
  if (query.section === "journey") redirect(href("journey-map"));
  const portalBase = base.startsWith("/sites/") ? "/sites/jobs" : "";
  const resetHref = portalBase + "/reset-password";
  const groups: ProfileGroup[] = [
    { title: "My profile", items: [
      { section: "about", label: "About you", Icon: UserRound,
        panel: <AboutYouProfile applicant={account.journey.applicant}/> },
      { section: "edit", label: "Personal details", Icon: Pencil,
        panel: <ProfileSetting id="account-edit-heading" title="Personal details" icon={<Pencil size={20}/>}
          action={<Link className={profileStyles.review} href={portalBase + "/signup/about-you"}>
            {account.journey.applicant ? "Edit application details" : "Add application details"}
          </Link>}>
          <CurrentSituation userId={userId}/>
          <ParticipantAccountForm type="profile" realm={realm} label="Save changes">
            <TextField label="Display name" name="name" isRequired defaultValue={account.name} minLength={2} maxLength={80}/>
            <TextField label="Timezone" name="timezone" isRequired defaultValue={account.timezone}/>
          </ParticipantAccountForm>
          <Link href={href("worker-profile")}>Cancel</Link>
        </ProfileSetting> },
      { section: "target", label: "Monthly earning target", Icon: Target,
        panel: <MonthlyTargetProfile userId={userId} journey={account.journey} planHref={href("vision")}/> },
    ] },
    { title: "Account settings", items: [
      { section: "language", label: "Introduction language", Icon: Languages, value: account.introductionLanguage.toUpperCase(),
        panel: <IntroductionLanguage current={account.introductionLanguage} realm={realm}/> },
      realm === "jobs"
        ? { section: "security", label: "Account security", Icon: KeyRound,
            panel: <ProfileSetting id="account-security-heading" title="Account security" icon={<KeyRound size={20}/>}>
              <ParticipantAccountForm realm={realm} type="pin" label="Change PIN">
                <SixDigitField type="password" label="Current PIN" name="currentPin" autoComplete="current-password" isRequired/>
                <SixDigitField type="password" label="New six-digit PIN" name="pin" autoComplete="new-password" isRequired/>
                <SixDigitField type="password" label="Confirm new PIN" name="confirmPin" autoComplete="new-password" isRequired/>
              </ParticipantAccountForm>
              <div className={accountStyles.panelLinks}><Link href={resetHref}>Forgot your PIN?</Link><Link href={href("worker-profile")}>Cancel</Link></div>
            </ProfileSetting> }
        : { label: "Account preferences", Icon: KeyRound, href: resetHref },
      { section: "payout", label: "Bank and payout details", Icon: Landmark, panel: <PayoutSettings {...{base, realm, userId}}/> },
    ] },
  ];
  return <AccountOverview base={base} selection={query.section} name={account.name} email={account.email} timezone={account.timezone}
    summary={realm === "jobs" && (context.navigation.data?.canReadOwnWallet
      ? <ConfirmedAdmissionEarnings userId={userId} base={base} linkWallet/>
      : context.navigation.status === "AVAILABLE" && <ProfileSetting id="admission-incentives" title="Admission incentives" icon={<GraduationCap size={20}/>}>
          <p>When you join an eligible role, admissions confirmed by an admin earn credit in your wallet.</p>
        </ProfileSetting>)}
    participantId={account.participantId ?? undefined} groups={groups}
    status={worker ? "Active worker assignment verified" : context.navigation.status === "UNAVAILABLE" ? "Account status temporarily unavailable" : "Candidate account"}
    termsHref={portalBase + "/terms"} privacyHref={portalBase + "/privacy"}/>;
}
