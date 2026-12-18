import { Prisma } from "@prisma/client";
import { levelAdmissions } from "@server/services/nicejobs/level-admissions";
import { z } from "zod";
import { Navigation, redirect, revalidatePath } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { levelLeads } from "@server/services/nicejobs/level-leads";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { AccessError } from "@server/services/authorization/engine";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { consumeSecurityBudget, RateLimitError, securityKey } from "@server/services/security/rate-limit";

export async function levelLeadForm(form: FormData) {
  const { site, paths } = await requestPortal("jobs", true);
  const operation = form.get("operation");
  const id = form.get("id");
  const revision = form.has("revision") ? Number(form.get("revision")) : undefined;
  try {
    const workspace = await requestJobsWorkspace();
    if (operation === "enquire" && workspace === "participant") {
      const token = z.uuid().parse(form.get("token"));
      await consumeSecurityBudget(securityKey("level-enquiry", token), 45, 60);
      await levelLeads.enquire(token, { name: form.get("name"), phone: form.get("phone"), consent: form.get("consent") === "on" });
      return { message: "Thank you. Your enquiry has been received." };
    }
    const session = await getWorkspacePortalSession(site);
    if (!session) return { error: "Sign in again to continue." };
    await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
    if (workspace === "admin") {
      if (operation === "milestone") await levelAdmissions.configure(session.userId, {
        jobKey: form.get("jobKey"), days: Number(form.get("days")), admissions: Number(form.get("admissions")), amount: form.get("amount"),
      });
      else if (operation === "reviewAdmission") await levelAdmissions.decide(session.userId, {
        id, revision, jobKey: form.get("jobKey"), action: form.get("decision"), note: form.get("note") ?? "", reference: form.get("reference") ?? "",
      });
      else return { error: "Open this action from its workspace." };
      revalidatePath(paths.admin);
      revalidatePath(paths.gateway);
      return { message: operation === "milestone" ? "Milestone published." : "Admission decision saved." };
    }
    if (workspace !== "participant") return { error: "Sign in as a participant to save leads." };
    if (operation === "requestAdmission") {
      await levelLeads.requestAdmission(session.userId, { id, revision, jobKey: form.get("jobKey") });
      revalidatePath(paths.admin);
      revalidatePath(paths.gateway);
      // The lead has just left the due or corrections filter. Keep its new state visible.
      redirect(paths.gateway + "?" + new URLSearchParams({ view: "level-details", job: String(form.get("jobKey")),
        tool: "level-leads", filter: "pending", leadId: String(id) }));
    }
    if (operation === "share" || operation === "rotate") {
      await levelLeads.createLink(session.userId, String(form.get("jobKey")), operation === "rotate");
      revalidatePath(paths.gateway);
      return { message: "Your referral link is ready." };
    }
    await levelLeads.save(session.userId, {
      jobKey: form.get("jobKey"), name: form.get("name"), phone: form.get("phone"), notes: form.get("notes"),
      stage: form.get("stage"), followUp: form.get("followUp") ?? "",
      ...(id ? { id, revision: form.has("revision") ? Number(form.get("revision")) : undefined } : { consent: form.get("consent") === "on" }),
    });
    revalidatePath(paths.gateway);
    return { message: id ? "Lead updated." : "Lead added." };
  } catch (error) {
    if (error instanceof Navigation) throw error;
    if (error instanceof AccessError || error instanceof NiceJobsError || error instanceof RateLimitError) return { error: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "That milestone already exists for this job." };
    if (error instanceof z.ZodError && operation === "milestone") return { error: "Choose a job, a positive admission target, 1–3,650 days and a positive INR amount." };
    if (error instanceof z.ZodError && operation === "reviewAdmission") return { error: "Check the admission decision and reference." };
    if (error instanceof z.ZodError) return { error: "Check the lead details. Enter a 10-digit Indian phone number or include the country code, and confirm permission to follow up." };
    safeDiagnostic("operation_failed");
    return { error: "We couldn’t save this lead. Please try again." };
  }
}
