import { notFound, redirect } from "next/navigation";
import { Introduction } from "@client/app/sites/jobs-ui/start-now";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";

export const metadata = { title: "Welcome tutorial | Nice Jobs", robots: { index: false, follow: false } };

export default async function WelcomeTutorial({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site, true);
  if (!session) redirect(paths.signup);
  if (session.needsJobsPinActivation) redirect(paths.signup + "/setup-pin");
  const progress = await candidateAboutYou.readOnboardingProgress(session.userId);
  if (!progress.introductionPending) redirect(paths.signup + "/complete");
  return <Introduction base={paths.home.replace(/\/$/, "")} />;
}
