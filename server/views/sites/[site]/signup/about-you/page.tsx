import { Feedback } from "@client/components/ui/feedback";
import { accountPreferences } from "@server/services/account/preferences";
import { z } from "zod";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { aboutYouOptions, candidateAboutYou, type AboutYou } from "@server/services/nicejobs/candidate-about-you";
import { JobsAuthShell } from "@client/app/sites/jobs-ui/auth-shell";
import { AboutYouForm } from "@client/app/app/nicejobs/about-you-form";

export const metadata = { title: "Tell us about yourself | Nice Jobs", robots: { index: false, follow: false } };
export default async function AboutYouPage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<{ application?: string | string[] }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  let initial: AboutYou | null;
  let account: Awaited<ReturnType<typeof accountPreferences.account>>;
  try { [initial, account] = await Promise.all([candidateAboutYou.read(session.userId), accountPreferences.account(session.userId)]); }
  catch { return <JobsAuthShell sidebar="illustration" paths={paths} mode="signup" eyebrow="YOUR PROFILE" title="Tell us about yourself" description="This helps us understand your current situation."><Feedback tone="danger">We could not load your profile right now. Please try again.</Feedback></JobsAuthShell>; }
  return <JobsAuthShell sidebar="illustration" paths={paths} mode="signup" eyebrow="YOUR PROFILE / STEP 1" title="Tell us about yourself" description="This helps us understand your current situation.">
    <AboutYouForm returnApplication={z.uuid().safeParse((await searchParams).application).data} saved={account.journey.applicant} base={paths.signup.replace(/\/signup$/, "")} options={aboutYouOptions} initial={initial} mode="ONBOARDING"/>
  </JobsAuthShell>;
}
