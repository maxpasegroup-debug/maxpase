import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getRegistrationIdentity } from "@server/services/portals/session";
import { prisma } from "@server/models/db";
import { JobsEmailAuthForm } from "@client/app/sites/[site]/email-auth-form";
import { JobsActivatePinForm } from "@client/app/sites/[site]/activate-pin-form";

export const metadata = { title: "Activate phone sign-in | Nice Jobs", robots: { index: false, follow: false } };
export default async function ActivatePin({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  const session = (await getRegistrationIdentity(site, true))?.session;
  if (!session) return <JobsEmailAuthForm paths={paths} />;
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { jobsPinHash: true } });
  if (user?.jobsPinHash) redirect(paths.gateway);
  return <JobsActivatePinForm paths={paths} />;
}
