import { redirect, revalidatePath } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession } from "@server/services/portals/session";
import { candidateAboutYou } from "@server/services/nicejobs/candidate-about-you";
import { consumeSecurityBudget, securityKey, RateLimitError } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export async function acknowledgeWelcomeIntroduction() {
  const { site, paths } = await requestPortal("jobs", true);
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  try {
    await candidateAboutYou.acknowledgeWelcomeIntroduction(session.userId);
  } catch {
    safeDiagnostic("operation_failed");
    return { error: "Could not save your progress. Please try again." };
  }
  revalidatePath(paths.signup + "/introduction");
  revalidatePath(paths.signup + "/complete");
  redirect(paths.signup + "/complete");
}

export async function completeOpportunityEcosystemAction() {
  const { site, paths } = await requestPortal("jobs", true);
  const session = await getPortalSession(site);
  if (!session) redirect(paths.login);
  let retry = false, missingProfile = false;
  try {
    await consumeSecurityBudget(securityKey("nicejobs:onboarding:ecosystem", session.userId), 10, 60);
    await candidateAboutYou.completeOpportunityEcosystem(session.userId);
  } catch (error) {
    if (error instanceof AccessError) missingProfile = true;
    else if (error instanceof RateLimitError || error instanceof NiceJobsError) retry = true;
    else { safeDiagnostic("operation_failed"); retry = true; }
  }
  if (missingProfile) redirect(`${paths.signup}/about-you`);
  if (retry) redirect(`${paths.signup}/next?error=retry`);
  redirect(paths.signup + "/next-stage");
}
