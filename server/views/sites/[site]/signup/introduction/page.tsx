import { RegistrationWorkflow } from "@client/app/sites/jobs-ui/registration-workflow";
import { notFound, redirect } from "next/navigation";
import { Introduction } from "@client/app/sites/jobs-ui/start-now";
import { registrationService, registrationPath, registrationStep } from "@server/services/nicejobs/registration";
import { requestPortal } from "@server/services/portals/request";
import { getRegistrationIdentity } from "@server/services/portals/session";

export const metadata = { title: "Welcome tutorial | Nice Jobs", robots: { index: false, follow: false } };

export default async function WelcomeTutorial({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = (await getRegistrationIdentity(site, true))?.session;
  if (session?.needsJobsPinActivation) redirect(paths.signup + "/setup-pin");
  if (session) {
    const record = await registrationService.read(session.userId);
    if (record) redirect(registrationPath(registrationStep(record), paths));
  }
  return <RegistrationWorkflow current={1} paths={paths} signedIn={!!session}><Introduction base={paths.home.replace(/\/$/, "")} /></RegistrationWorkflow>;
}
