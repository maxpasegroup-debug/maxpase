import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";

export const metadata = { title: "My workspace | Nice Jobs", robots: { index: false, follow: false } };

export default async function MonthlyEarningTargetPage({ params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (site.id !== "jobs") notFound();
  redirect(paths.gateway + "?view=home");
}
