import { redirect, notFound } from "next/navigation";
import { AccountWelcome } from "@client/app/sites/jobs-ui/account-welcome";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";

export const metadata = { title: "Welcome to NICEJOBS!", robots: { index: false, follow: false } };
export default async function RegistrationComplete({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site); if (site.id !== "jobs") notFound();
  const session = await getPortalSession(site); if (!session) redirect(paths.login);
  return <AccountWelcome continueHref={`${paths.signup}/about-you`} />;
}
