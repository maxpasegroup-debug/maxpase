import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
export async function generateMetadata({ params }: { params: Promise<{ site: string }> }): Promise<Metadata> { const { site } = await requestPortal((await params).site); return { title: site.name, description: site.id === "jobs" ? "Explore approved opportunities, learn through practice, and work towards earning with clear terms and guidance." : site.description, alternates: { canonical: `https://${site.domain}` } }; }
// The landing layout keeps the homepage mounted underneath its account routes.
export default async function PortalLanding({ params, searchParams }: {
  params: Promise<{ site: string }>; searchParams: Promise<{ intro?: string }>;
}) {
  if ((await searchParams).intro === "1") {
    const { paths } = await requestPortal((await params).site);
    redirect(paths.signup + "?intro=1");
  }
  return null;
}
