import { Bell, BriefcaseBusiness, CircleHelp, FileCheck2, KeyRound, Languages, Landmark, LogOut } from "lucide-react";
import { ParticipantAccountForm } from "@client/app/app/nicejobs/participant-account-form";
import { ParticipantPayoutEditor } from "@client/app/app/nicejobs/participant-payout-editor";
import { ChoiceField } from "@client/components/ui/choice-field";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { Feedback } from "@client/components/ui/feedback";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { Button } from "@client/components/ui/primitives";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { participantPayoutDetails } from "@server/services/nicejobs/participant-payout-details";
import { readPublicIntroCatalog } from "@server/services/nicejobs/public-catalog";
import { portalLogoutAction } from "@server/view-actions/ssr-function";
import { AboutYouProfile } from "./about-you-profile";
import { AccountOverview } from "./account-overview";
import { MonthlyTargetProfile } from "./monthly-target-profile";
import type { OverviewPageProps } from "./overview-types";
import { ProfileApplicationChart } from "./profile-application-chart";
import { ProfileProjectOverview } from "./profile-project-overview";
import styles from "@client/app/app/nicejobs/overview.module.css";
import accountStyles from "@client/app/app/nicejobs/overview-account.module.css";

export async function OverviewProfile({ base, context, worker, userId, query, realm }: OverviewPageProps) {
  const { account } = context;
  const href = (view: string) => base + "?view=" + view;
  const profile = href("worker-profile");
  const preference = (section: string) => profile + "&section=" + section + "#profile-preference";
  const portalBase = base.startsWith("/sites/") ? "/sites/jobs" : "";
  const resetHref = portalBase + "/reset-password";
  const editing = query.section === "edit" || query.section === "language";
  let editor;
  let payoutPanel;
  const panelClass = styles.card + " " + accountStyles.editor;
  if (editing) {
    const languages = await dashboardRead(() => readPublicIntroCatalog(process.env.NODE_ENV === "development"));
    editor = <section id="profile-preference" tabIndex={-1} className={panelClass} aria-labelledby="account-edit-heading">
      <h2 id="account-edit-heading">Edit personal details</h2>
      <ParticipantAccountForm type="profile" realm={realm} label="Save changes">
        <TextField label="Display name" name="name" isRequired defaultValue={account.name} minLength={2} maxLength={80} />
        <TextField label="Timezone" name="timezone" isRequired defaultValue={account.timezone} />
        {languages.data?.items.length
          ? <ChoiceField name="language" label="Introduction recording language" defaultValue={account.introductionLanguage}
              required options={languages.data.items.map(item => ({ label: item.languageName, value: item.languageCode }))} />
          : <p>Recording preferences are temporarily unavailable.</p>}
      </ParticipantAccountForm>
      <Link href={profile}>Cancel</Link>
    </section>;
  } else if (realm === "jobs" && query.section === "security") {
    editor = <section id="profile-preference" tabIndex={-1} className={panelClass} aria-labelledby="account-security-heading">
      <h2 id="account-security-heading">Account security</h2>
      <ParticipantAccountForm realm={realm} type="pin" label="Change PIN">
        <SixDigitField type="password" label="Current PIN" name="currentPin" autoComplete="current-password" isRequired />
        <SixDigitField type="password" label="New six-digit PIN" name="pin" autoComplete="new-password" isRequired />
        <SixDigitField type="password" label="Confirm new PIN" name="confirmPin" autoComplete="new-password" isRequired />
      </ParticipantAccountForm>
      <div className={styles.actions}><Link href={resetHref}>Forgot your PIN?</Link><Link href={profile}>Cancel</Link></div>
    </section>;
  } else if (query.section === "payout") {
    const payout = realm === "jobs" ? await dashboardRead(() => participantPayoutDetails.read(userId)) : null;
    payoutPanel = <>
      {payout === null
        ? <p>Review your recorded payouts in your wallet. To change your payment details, contact support.</p>
        : payout.status === "AVAILABLE"
          ? <ParticipantPayoutEditor details={payout.data} />
          : <Feedback tone="warning">{payout.status === "UNAUTHORIZED"
            ? "Bank details are unavailable for this account."
            : "Bank details could not be loaded. Please try again later."}</Feedback>}
      <div className={accountStyles.bankLinks}>
        <Link href={href("worker-payouts")}>Payout records</Link>
        <Link href={href("worker-help") + (realm === "jobs" ? "&topic=payout#support-topic" : "&topic=request")}>{realm === "jobs" ? "Payout support" : "Contact support"}</Link>
      </div>
    </>;
  }

  const groups = [
    { title: "Preferences and support", items: [
      { label: "Introduction language", Icon: Languages, href: preference("language"), value: account.introductionLanguage.toUpperCase() },
      realm === "jobs"
        ? { label: "Account security", Icon: KeyRound, href: preference("security") }
        : { label: "Account preferences", Icon: KeyRound, href: resetHref },
      { label: "Notifications", Icon: Bell, href: href("notifications") },
      { label: "Help and support", Icon: CircleHelp, href: href("worker-help") },
    ] },
    { title: "Opportunities and payments", items: [
      { label: "Applications and offers", Icon: BriefcaseBusiness, href: href("my-applications") },
      { label: "My agreements", Icon: FileCheck2, href: href("opportunity-agreement") },
      { label: "Bank and payout details", Icon: Landmark, href: payoutPanel ? profile + "#bank-payout-setting" : preference("payout"),
        disclosure: { id: "bank-payout-setting", panel: payoutPanel } },
    ] },
  ];

  return <AccountOverview name={account.name} email={account.email} timezone={account.timezone}
    participantId={account.participantId ?? undefined} editHref={preference("edit")} groups={groups} editor={editor}
    status={worker ? "Active worker assignment verified" : context.navigation.status === "UNAVAILABLE" ? "Account status temporarily unavailable" : "Candidate account"}
    termsHref={portalBase + "/terms"} privacyHref={portalBase + "/privacy"}
    signOut={<ConfirmationForm confirmLabel="Sign out" prompt="Sign out of this NICEJOBS session?" action={portalLogoutAction}>
      <HiddenField name="site" value="jobs" />
      <Button className={accountStyles.logout} type="submit" variant="light" startContent={<LogOut size={17} aria-hidden="true" />}>
        <FormPendingLabel>Sign out</FormPendingLabel>
      </Button>
    </ConfirmationForm>}>
    <AboutYouProfile userId={userId} applicant={account.journey.applicant} reviewHref={portalBase + "/signup/about-you"} />
    <MonthlyTargetProfile userId={userId} journey={account.journey} planHref={href("vision")} />
    <ProfileApplicationChart userId={userId} />
    <ProfileProjectOverview base={base} />
  </AccountOverview>;
}
