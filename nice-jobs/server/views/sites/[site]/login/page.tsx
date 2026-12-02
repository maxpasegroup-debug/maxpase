import type { Metadata } from "next";
import { requestPortal } from "@server/services/portals/request";
import { JobsPhoneAuthForm } from "@client/app/sites/[site]/phone-auth-form";
export async function generateMetadata({ params }: { params: Promise<{ site: string }> }): Promise<Metadata> { const { site } = await requestPortal((await params).site); return { title: `Sign in | ${site.name}`, robots: { index: false, follow: false } }; }
export default async function PortalLogin({ params }: { params: Promise<{ site: string }> }) {
  const { paths } = await requestPortal((await params).site);
  return <JobsPhoneAuthForm paths={paths} />;
}
