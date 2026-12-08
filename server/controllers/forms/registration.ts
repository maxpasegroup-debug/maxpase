import { z } from "zod";
import { redirect, revalidatePath } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { getRegistrationIdentity, getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { registrationService } from "@server/services/nicejobs/registration";
import { registrationPolicies } from "@server/services/nicejobs/registration-documents";
import { registrationMail } from "@server/services/nicejobs/registration-email";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";

export type RegistrationResult = { error?: string; message?: string };
export async function updateRegistration(form: FormData): Promise<RegistrationResult> {
  const { site, paths } = await requestPortal("jobs", true);
  const admin = await requestJobsWorkspace() === "admin";
  const session = admin ? await getWorkspacePortalSession(site) : (await getRegistrationIdentity(site))?.session;
  if (!session) redirect(admin ? paths.admin : paths.login);
  await consumeSecurityBudget(securityKey("registration:change", session.userId), 40, 60);
  const revision = z.string().regex(/^\d+$/).transform(Number).safeParse(form.get("revision"));
  if (!revision.success) return { error: "Refresh the application before continuing." };
  let approvedId: string | undefined;
  try {
    const action = form.get("action");
    if (action === "retry-email" || (admin && action === "resend-email")) {
      const candidate = admin ? z.string().min(1).max(200).parse(form.get("candidate")) : session.userId;
      await consumeSecurityBudget(securityKey("registration:email-retry", candidate), 3, 3600);
      if (await registrationService.retryConfirmation(session.userId, candidate, admin, action === "resend-email" ? revision.data : undefined)) approvedId = candidate;
    } else if (admin && action === "policy") {
      const operation = form.get("operation");
      const command = { key: form.get("key"), version: form.get("version"), operation,
        ...(operation !== "create" && { revision: revision.data }),
        ...((operation === "create" || operation === "edit") && { title: form.get("title"), body: form.get("body") }),
        ...((operation === "publish" || operation === "activate") && { expectedActive: form.get("expectedActive") }) };
      await registrationPolicies.update(session.userId, command);
    } else if (admin && action === "rerun") {
      const candidate = z.string().min(1).max(200).parse(form.get("candidate"));
      if (await registrationService.rerun(session.userId, candidate, revision.data)) approvedId = candidate;
    } else if (admin && action === "decide") {
      const candidate = z.string().min(1).max(200).parse(form.get("candidate"));
      if (await registrationService.decide(session.userId, candidate, revision.data, String(form.get("decision")), form.get("remarks"))) approvedId = candidate;
    } else if (!admin && (action === "review" || action === "accept-document")) {
      await registrationService.reviewDocument(session.userId, String(form.get("key")), String(form.get("version")), revision.data,
        action === "accept-document" ? { sessionId: session.sessionId } : undefined);
    } else if (!admin && action === "accept") {
      if (await registrationService.accept(session.userId, revision.data, {
        participation: form.get("participation"), incentive: form.get("incentive")
      }, session.sessionId)) approvedId = session.userId;
    } else return { error: "This action is unavailable for your account." };
  } catch (error) {
    if (error instanceof NiceJobsError) return { error: error.message };
    if (error instanceof z.ZodError) return { error: "Check the fields. Rejections and requests for information require remarks." };
    return { error: "Could not update this application. Refresh and try again." };
  }
  if (approvedId) await registrationMail.processOne(approvedId).catch(() => {});
  revalidatePath(paths.admin);
  revalidatePath(paths.signup + "/complete");
  if (admin) {
    const messages: Record<string, string> = { "retry-email": "Confirmation status updated.", "resend-email": "Confirmation resend requested.", decide: "Decision recorded.", policy: "Policy version updated.", rerun: "Eligibility checked." };
    return { message: messages[String(form.get("action"))] };
  }
  redirect(paths.signup + "/complete");
}
