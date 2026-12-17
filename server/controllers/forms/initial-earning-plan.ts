import { earningPlanSetupHref } from "@server/services/nicejobs/journey-profile";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { redirect } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { initialEarningPlan } from "@server/services/nicejobs/initial-earning-plan";
import { consumeSecurityBudget, securityKey, RateLimitError } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { z } from "zod";

export async function completeInitialEarningPlanAction(form: FormData) {
  const { site, paths } = await requestPortal("jobs", true);
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  let retry = false, missingPrerequisite = false;
  try {
    await consumeSecurityBudget(securityKey("nicejobs:onboarding:initial-earning-plan", session.userId), 10, 60);
    if (form.get("plan") === "personal") await candidateAboutYou.completeInitialEarningPlan(session.userId);
    else await initialEarningPlan.plan(session.userId, String(form.get("opportunity")), true, String(form.get("focus")));
  } catch (error) {
    if (error instanceof AccessError) missingPrerequisite = true;
    else if (error instanceof RateLimitError || error instanceof NiceJobsError) retry = true;
    else { safeDiagnostic("operation_failed"); retry = true; }
  }
  if (missingPrerequisite) redirect(earningPlanSetupHref(paths.gateway));
  if (retry) {
    const query = new URLSearchParams({ error: "retry" });
    const reference = z.uuid().safeParse(form.get("opportunity"));
    if (form.get("plan") !== "personal" && reference.success) query.set("opportunity", reference.data);
    redirect(`${paths.signup}/target-complete?${query}`);
  }
  redirect(paths.signup + "/plan-complete");
}
