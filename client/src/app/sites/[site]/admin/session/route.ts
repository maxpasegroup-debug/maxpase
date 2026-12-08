import { redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getAuthorizedPortalSession, getLegacyJobsAdmin, setPortalCookie } from "@server/services/portals/session";

export async function GET(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site, paths } = await requestPortal((await params).site);
  if (!await getAuthorizedPortalSession(site, false, "admin")) {
    const legacy = await getLegacyJobsAdmin(site);
    if (legacy) {
      // A participant can sign in concurrently in another tab. Write only the admin cookie.
      await setPortalCookie(site, legacy.token, legacy.session.expiresAt, "admin");
    }
  }
  redirect(paths.admin + new URL(request.url).search);
}
