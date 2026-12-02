import { redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";

export default async function ContactPage({ params }: { params: Promise<{ site: string }> }) {
  const { paths } = await requestPortal((await params).site);
  redirect(paths.home + "#contact");
}
