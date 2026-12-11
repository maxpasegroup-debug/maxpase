import { redirect, revalidatePath } from "@server/http/context";
import { ZodError } from "zod";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { consumeSecurityBudget, securityKey, RateLimitError } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export type MonthlyTargetActionState = { error?: string; message?: string };
export async function saveMonthlyEarningTargetAction(_state: MonthlyTargetActionState, form: FormData): Promise<MonthlyTargetActionState> {
  const { site, paths } = await requestPortal("jobs", true);
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  const onboarding = form.get("mode") === "ONBOARDING";
  try {
    await consumeSecurityBudget(securityKey("nicejobs:profile:monthly-target", session.userId), 10, 60);
    await candidateAboutYou.saveMonthlyEarningTarget(session.userId, form.get("monthlyTarget"), onboarding, onboarding ? { reason: form.get("reason"), minutes: form.get("minutes") } : undefined, typeof form.get("targetMonth")==="string" ? String(form.get("targetMonth")) : undefined);
  } catch (error) {
    if (error instanceof ZodError) return { error: "Check your target, reason and daily time." };
    if (error instanceof RateLimitError) return { error: error.message };
    if (error instanceof NiceJobsError) return { error: error.message };
    if (error instanceof AccessError) return { error: "Complete the earlier Nice Jobs steps before saving this target." };
    safeDiagnostic("operation_failed");
    return { error: "We could not save this yet. Please try again." };
  }
  if (onboarding) redirect(`${paths.signup}/target-complete`);
  if (form.has("targetMonth")) revalidatePath(paths.gateway);
  return { message: "Your monthly earning target has been updated." };
}
