import { headers } from "@server/http/context";
import { revalidatePath } from "@server/http/context";
import { redirect } from "@server/http/context";
import { z } from "zod";
import { requireSession } from "@server/services/auth/guards";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { requestPortal } from "@server/services/portals/request";
import { siteByHost } from "@server/services/portals/sites";
import { validateActionOrigin } from "@server/services/security/origin";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";
import { operationsService } from "@server/services/domain/operations-service";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { AccessError } from "@server/services/authorization/engine";
import { participantDashboard } from "@server/services/nicejobs/participant-dashboard";
import { adminWorkspaceTools } from "@server/services/nicejobs/admin-workspace-tools";

export async function dashboardNotificationAction(_state: { message?: string; ok?: boolean }, form: FormData) {
  let userId: string;
  let adminInbox: boolean;
  if (form.get("realm") === "jobs") {
    const { site, paths } = await requestPortal("jobs", true), session = await getWorkspacePortalSession(site);
    adminInbox = await requestJobsWorkspace() === "admin";
    if (!session) redirect(adminInbox ? paths.admin : paths.login);
    userId = session.userId;
    await consumeSecurityBudget(securityKey("authenticated", userId), 300, 60);
  } else {
    const h = await headers();
    if (siteByHost(h.get("host"))) throw new AccessError("Access denied");
    validateActionOrigin(h.get("origin"), h.get("host"), process.env.APP_ORIGIN);
    userId = (await requireSession()).userId;
    adminInbox = form.get("inbox") === "admin";
  }
  try {
    const id = z.string().min(1).max(200).parse(form.get("id"));
    const read = z.enum(["true", "false"]).parse(form.get("read")) === "true";
    if (adminInbox) {
      await adminWorkspaceTools.markNotificationRead(userId, {
        companyId: form.get("companyId") ?? undefined, divisionId: form.get("divisionId") ?? undefined,
      }, id, read);
    } else {
      const visible = await participantDashboard.notifications(userId);
      if (!visible.data?.some(n => n.id === id)) throw new AccessError("Notification unavailable");
      await operationsService.markRead(userId, id, read);
    }
    revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
    return { ok: true, message: "Notification updated." };
  } catch (error) {
    if (!(error instanceof AccessError) && !(error instanceof z.ZodError)) safeDiagnostic("operation_failed");
    return { ok: false, message: "Notification could not be updated. Refresh and try again." };
  }
}
