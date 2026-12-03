import { redirect, notFound } from "next/navigation";
import { AccountWelcome } from "@client/app/sites/jobs-ui/account-welcome";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";

export const metadata = { title: "Welcome to NICEJOBS!", robots: { index: false, follow: false } };
export default async function RegistrationComplete({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site); if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site); if (!session) redirect(paths.login);
  if ((await candidateAboutYou.readOnboardingProgress(session.userId)).introductionPending) redirect(paths.signup + "/introduction");
  return <AccountWelcome homeHref={paths.home} continueHref={`${paths.signup}/about-you`} />;
}
