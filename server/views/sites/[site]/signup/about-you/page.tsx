import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { registrationService, registrationPath, registrationStep } from "@server/services/nicejobs/registration";
import { aboutYouInput } from "@server/services/nicejobs/candidate-about-you";
import { Feedback } from "@client/components/ui/feedback";
import { accountPreferences } from "@server/services/account/preferences";
import { z } from "zod";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getRegistrationIdentity } from "@server/services/portals/session";
import { aboutYouOptions, candidateAboutYou, type AboutYou } from "@server/services/nicejobs/candidate-about-you";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import { AboutYouForm } from "@client/app/app/nicejobs/about-you-form";

export const metadata = { title: "Tell us about yourself | Nice Jobs", robots: { index: false, follow: false } };
export default async function AboutYouPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ application?: string | string[] }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = (await getRegistrationIdentity(site))?.session;
  if (!session) redirect(paths.login);
  const record = await registrationService.read(session.userId);
  const step = registrationStep(record);
  if (step !== 2 && step !== 7) redirect(registrationPath(step, paths));
  let initial: AboutYou | null;
  let account: Awaited<ReturnType<typeof accountPreferences.account>>;
  try { [initial, account] = await Promise.all([candidateAboutYou.read(session.userId), accountPreferences.account(session.userId)]); }
  catch { return <JobsAuthShell sidebar="illustration" showNavigation={false} paths={paths} mode="signup" eyebrow="YOUR PROFILE" title="Tell us about yourself" description="This helps us understand your current situation."><Feedback tone="danger">We could not load your profile right now. Please try again.</Feedback></JobsAuthShell>; }
  if (step === 2 && record) {
    const application = JSON.parse(record.answers);
    const draft = application.draft ?? application;
    return <RegistrationWorkflow current={2} paths={paths} signedIn completedSteps={record.status === "ADDITIONAL_INFORMATION_REQUIRED" ? [3, 4] : []}>
      <p>Complete your application. You can save a draft at any time.</p>
      <p>{account.name} · {session.email}</p>
      {record.status === "ADDITIONAL_INFORMATION_REQUIRED" && <Feedback>Additional information required. {record.remarks}</Feedback>}
      <AboutYouForm mode="REGISTRATION" revision={record.revision} base={paths.signup.replace(/\/signup$/, "")} options={aboutYouOptions}
        initial={aboutYouInput.safeParse(draft.aboutYou).data ?? initial} saved={Object.keys(draft).length ? draft : account.journey.applicant}/>
    </RegistrationWorkflow>;
  }
  return <JobsAuthShell sidebar="illustration" showNavigation={false} paths={paths} mode="signup" eyebrow="YOUR PROFILE" title="Tell us about yourself" description="This helps us understand your current situation.">
    <AboutYouForm returnApplication={z.uuid().safeParse((await searchParams).application).data} saved={account.journey.applicant} base={paths.signup.replace(/\/signup$/, "")} options={aboutYouOptions} initial={initial} mode="ONBOARDING"/>
  </JobsAuthShell>;
}
