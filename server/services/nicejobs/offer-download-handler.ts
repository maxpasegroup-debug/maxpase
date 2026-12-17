import { headers } from "@server/http/context";
import { getSession } from "@server/services/auth/session";
import { requestPortal } from "@server/services/portals/request";
import { getWorkspacePortalSession } from "@server/services/portals/session";
import { siteByHost } from "@server/services/portals/sites";
import { consumeSecurityBudget, securityKey, RateLimitError } from "@server/services/security/rate-limit";
import { offerDocumentService } from "./offer-document";
import { AccessError } from "@server/services/authorization/engine";
import { z } from "zod";

export async function offerDownload(reference: string, portal: boolean, format: string = "pdf") {
  try {
    let userId: string;
    if (portal) {
      const { site } = await requestPortal("jobs");
      const session = await getWorkspacePortalSession(site);
      if (!session) return new Response("Sign in required", { status: 401 });
      userId = session.userId;
    } else {
      if (siteByHost((await headers()).get("host"))) throw new AccessError("Offer unavailable");
      const session = await getSession();
      if (!session) return new Response("Sign in required", { status: 401 });
      userId = session.userId;
    }
    await consumeSecurityBudget(securityKey("offer-download", userId), 30, 60);
    if (format !== "pdf") return new Response("Choose PDF to download this offer.", { status: 406, headers: { "Cache-Control": "no-store" } });
    const document = await offerDocumentService.download(userId, reference);
    return new Response(document.content, { headers: { "Content-Type": document.contentType, "Content-Disposition": `attachment; filename="${document.filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'" } });
  } catch (error) {
    if (error instanceof RateLimitError) return new Response("Too many downloads. Try again later.", { status: 429, headers: { "Cache-Control": "no-store" } });
    return new Response(error instanceof AccessError || error instanceof z.ZodError ? "Offer unavailable" : "Offer download temporarily unavailable", { status: error instanceof AccessError || error instanceof z.ZodError ? 403 : 503, headers: { "Cache-Control": "no-store" } });
  }
}
