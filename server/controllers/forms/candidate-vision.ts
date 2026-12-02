import { headers } from "@server/http/context";
import { redirect } from "@server/http/context";
import { revalidatePath } from "@server/http/context";
import { ZodError } from "zod";
import { getPortalSession } from "@server/services/portals/session";
import { requestPortal } from "@server/services/portals/request";
import { validateActionOrigin } from "@server/services/security/origin";
import { consumeSecurityBudget, securityKey, RateLimitError } from "@server/services/security/rate-limit";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { candidateVision } from "@server/services/nicejobs/candidate-vision";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { AccessError } from "@server/services/authorization/engine";

export type VisionState = { success?: string; error?: string };
export async function saveCandidateVision(_state: VisionState, form: FormData): Promise<VisionState> {
  const { site, paths } = await requestPortal("jobs", true);
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  const h = await headers();
  validateActionOrigin(h.get("origin"), h.get("host"));
  try {
    await consumeSecurityBudget(securityKey("nicejobs:vision", session.userId), 10, 60);
    await candidateVision.save(session.userId, { ...(form.get("dailyMinutes") ? { dailyMinutes: Number(form.get("dailyMinutes")) } : {}), outcome: form.get("outcome"), reason: form.get("reason"), nextStep: form.get("nextStep") });
    revalidatePath(paths.gateway);
    return { success: "Your personal goal was saved." };
  } catch (error) {
    if (error instanceof ZodError) return { error: "Enter a goal and a first step. Keep each under 160 characters." };
    if (error instanceof NiceJobsError || error instanceof RateLimitError) return { error: error.message };
    if (error instanceof AccessError) return { error: "Your account cannot update this goal." };
    safeDiagnostic("operation_failed");
    return { error: "Your goal could not be saved. Please try again." };
  }
}
