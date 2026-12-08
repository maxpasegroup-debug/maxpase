import { headers } from "@server/http/context";
import { redirect } from "@server/http/context";
import { requireSession } from "@server/services/auth/guards";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { requestPortal } from "@server/services/portals/request";
import { siteByHost } from "@server/services/portals/sites";
import { validateActionOrigin } from "@server/services/security/origin";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";

export async function requireWorkforceFormActor(form: FormData) {
  if (form.get("realm") === "jobs") {
    const { site, paths } = await requestPortal("jobs", true);
    const session = await getWorkspacePortalSession(site);
    if (!session) redirect(await requestJobsWorkspace() === "admin" ? paths.admin : paths.login);
    await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
    return session.userId;
  }

  const h = await headers();
  if (siteByHost(h.get("host"))) throw new AccessError("Access denied");
  validateActionOrigin(h.get("origin"), h.get("host"), process.env.APP_ORIGIN);
  return (await requireSession()).userId;
}
