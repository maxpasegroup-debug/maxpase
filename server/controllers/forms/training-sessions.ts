import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { trainingSessions } from "@server/services/nicejobs/training-sessions";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { AccessError } from "@server/services/authorization/engine";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { consumeSecurityBudget, RateLimitError, securityKey } from "@server/services/security/rate-limit";

function value(form: FormData, key: string) {
  const item = form.get(key);
  return typeof item === "string" && item.trim() ? item.trim() : null;
}
function number(form: FormData, key: string) {
  const item = value(form, key);
  if (item === null) return null;
  const parsed = Number(item);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function trainingSessionForm(form: FormData) {
  const { site, paths } = await requestPortal("jobs", true);
  const workspace = await requestJobsWorkspace();
  const session = await getWorkspacePortalSession(site);
  if (!session) return { error: "Sign in again to manage training sessions." };
  if (workspace !== "admin") return { error: "Open this action from the director workspace." };
  const operation = form.get("operation");
  try {
    await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
    const versionId = value(form, "versionId");
    const jobKey = value(form, "jobKey");
    if (!versionId || !jobKey) return { error: "Open Live sessions for the selected job level." };
    if (operation === "create" || operation === "update") {
      const id = value(form, "id") ?? undefined;
      if ((operation === "update") !== !!id) return { error: "Reopen the session from this job’s Live sessions tab." };
      await trainingSessions.save(session.userId, {
        id, jobKey,
        revision: number(form, "revision") ?? 0,
        divisionId: value(form, "divisionId"),
        versionId,
        title: value(form, "title"),
        description: value(form, "description"),
        facilitator: value(form, "facilitator"),
        startDate: value(form, "startDate"),
        startTime: value(form, "startTime"),
        endDate: value(form, "endDate"),
        endTime: value(form, "endTime"),
        timezone: value(form, "timezone"),
        location: value(form, "location"),
        joinUrl: value(form, "joinUrl"),
        capacity: number(form, "capacity"),
      });
      revalidatePath(paths.admin + "/workspaces/templates");
      revalidatePath(paths.admin);
      revalidatePath(paths.gateway);
      return { message: operation === "update" ? "Training session updated." : "Training session scheduled." };
    }
    if (operation === "cancel") {
      await trainingSessions.cancel(session.userId, { versionId, jobKey, id: value(form, "id"), revision: number(form, "revision") ?? 0 });
      revalidatePath(paths.admin + "/workspaces/templates");
      revalidatePath(paths.admin);
      revalidatePath(paths.gateway);
      return { message: "Training session cancelled." };
    }
    return { error: "Open this action from training sessions." };
  } catch (error) {
    if (error instanceof NiceJobsError || error instanceof AccessError || error instanceof RateLimitError) return { error: error.message };
    if (error instanceof z.ZodError) return { error: "Check the session title, business area, date, start and end times, timezone and optional link." };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "This session was already saved. Refresh the list." };
    safeDiagnostic("operation_failed");
    return { error: "We couldn’t save this training session. Please try again." };
  }
}
