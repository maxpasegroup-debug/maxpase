import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requestPortal } from "@server/services/portals/request";
import { JobsPhoneAuthForm } from "@client/app/sites/[site]/phone-auth-form";
export async function generateMetadata({ params }: { params: Promise<{ site: string }> }): Promise<Metadata> { const { site } = await requestPortal((await params).site); return { title: `Sign in | ${site.name}`, robots: { index: false, follow: false } }; }
export default async function PortalLogin({ params, searchParams }: {
  params: Promise<{ site: string }>; searchParams: Promise<{ invite?: string | string[]; method?: string | string[] }>;
}) {
  const { paths } = await requestPortal((await params).site);
  const { invite, method } = await searchParams;
  const invitation = z.uuid().safeParse(invite);
  if (invitation.success) {
    const query = new URLSearchParams({ challenge: invitation.data });
    if (method === "email") query.set("method", "email");
    redirect(paths.login.replace(/\/login$/, "/activate") + "?" + query);
  }
  return <JobsPhoneAuthForm paths={paths} />;
}
