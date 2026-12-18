import { changeParticipantPin } from "@server/services/auth/jobs-pin-activation";
import { z } from "zod";
import { requestPortal } from "@server/services/portals/request";
import { getPortalSession, getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { requireSession } from "@server/services/auth/guards";
import { headers, revalidatePath } from "@server/http/context";
import { siteByHost } from "@server/services/portals/sites";
import { AccessError } from "@server/services/authorization/engine";
import { participantAccount } from "@server/services/nicejobs/participant-account";
import { participantPayoutDetails, PayoutDetailsError } from "@server/services/nicejobs/participant-payout-details";
import { niceJobsIntroMedia } from "@server/services/nicejobs/intro-media";
import { consumeSecurityBudget, RateLimitError, securityKey } from "@server/services/security/rate-limit";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export async function saveParticipantAccount(form: FormData): Promise<{ message?: string; error?: string }> {
  try {
    const command = Object.fromEntries(form);
    const portal = command.realm === "jobs";
    if (!portal && siteByHost((await headers()).get("host")))
      throw new AccessError("Use the correct account portal.");
    const staffAction = ["resolve", "reassign", "escalate", "route"].includes(String(command.type));
    if (portal && (await requestJobsWorkspace() === "admin") !== staffAction)
      throw new AccessError("Open this action from its workspace.");
    const session = portal
      ? await getWorkspacePortalSession((await requestPortal("jobs", true)).site)
      : await requireSession();
    if (!session) throw new AccessError("Sign in to continue.");
    await consumeSecurityBudget(securityKey("nicejobs:participant-account", session.userId), 20, 60);
    if (command.type === "pin") {
      if (!portal) throw new AccessError("Open security settings in the NICEJOBS portal.");
      await consumeSecurityBudget(securityKey("nicejobs:change-pin", session.userId), 5, 900);
      await changeParticipantPin(session.userId, session.sessionId, {
        currentPin: form.get("currentPin"),
        pin: form.get("pin"),
        confirmPin: form.get("confirmPin"),
      });
      return { message: "PIN changed. Your other sessions have been signed out." };
    }
    const languages =
      (command.type === "profile" || command.type === "language") && form.has("language")
        ? (await niceJobsIntroMedia.publicCatalog()).items.map((r) => r.languageCode)
        : [];
    await participantAccount.save(session.userId, command, languages);
    return {
      message:
        command.type === "request" ? "Your request was sent to the support queue." : "Changes saved.",
    };
  } catch (e) {
    if (e instanceof AccessError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: "Check the fields and try again." };
    safeDiagnostic("operation_failed");
    return { error: "Could not save this change. Review the page and retry." };
  }
}

export async function saveParticipantPayoutDetails(form: FormData) {
  const { site } = await requestPortal("jobs", true);
  try {
    const session = await getPortalSession(site);
    if (!session) return { error: "Sign in again to save your bank details." };
    await participantPayoutDetails.save(session.userId, {
      accountHolderName: form.get("accountHolderName"),
      bankName: form.get("bankName"),
      accountNumber: form.get("accountNumber"),
      confirmAccountNumber: form.get("confirmAccountNumber"),
      ifsc: form.get("ifsc"),
      currentPin: form.get("currentPin"),
      expectedRevision: form.get("expectedRevision"),
    });
    revalidatePath("/sites/jobs/gateway");
    revalidatePath("/gateway");
    return { message: "Your bank details have been saved." };
  } catch (error) {
    if (error instanceof PayoutDetailsError) return { error: error.message, stale: error.code === "CONFLICT" };
    if (error instanceof AccessError || error instanceof RateLimitError) return { error: error.message };
    safeDiagnostic("operation_failed");
    return { error: "Could not save your bank details. Please try again." };
  }
}
