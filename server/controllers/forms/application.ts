import { headers } from "@server/http/context";
import { trackerParticipants } from "@server/services/nicejobs/tracker-participants";
import { monthlyActivityPlans } from "@server/services/nicejobs/monthly-activity-plans";
import { revalidatePath } from "@server/http/context";
import { redirect } from "@server/http/context";
import { ZodError } from "zod";
import { requireSession } from "@server/services/auth/guards";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { requestPortal } from "@server/services/portals/request";
import { requirePortalAccess } from "@server/services/portals/policy";
import { siteByHost } from "@server/services/portals/sites";
import { validateActionOrigin } from "@server/services/security/origin";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { applicationService } from "@server/services/nicejobs/applications";
import { niceJobsService } from "@server/services/nicejobs/service";
import { recruitmentService } from "@server/services/nicejobs/recruitment";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { leadService, LeadDuplicateError } from "@server/services/nicejobs/leads";
import { employeeService } from "@server/services/nicejobs/employee";
import { knowledgeService } from "@server/services/nicejobs/knowledge";
import { performanceService } from "@server/services/nicejobs/performance";
import { financeService } from "@server/services/nicejobs/finance";
import { niceJobsAutomationControl } from "@server/services/nicejobs/automation-control";
import { workforceExceptions } from "@server/services/nicejobs/workforce-exceptions";
import { siaService } from "@server/services/sia/service";
import { preOfferService } from "@server/services/nicejobs/pre-offer";
import { goalService } from "@server/services/nicejobs/goals";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { prisma } from "@server/models/db";
import type { SiaResponse } from "@server/services/sia/registry";
export type ApplicationActionState = { success?: string; error?: string; reference?: string; applicationId?: string | null; response?: SiaResponse; duplicates?: { matches: { id: string; name: string }[]; token: string } };
export async function applicationAction(_state: ApplicationActionState, form: FormData): Promise<ApplicationActionState> {
  let userId: string;
  let participant = false;
  if (form.get("realm") === "jobs") {
    const { site, paths } = await requestPortal("jobs", true);
    const session = await getWorkspacePortalSession(site);
    if (!session) redirect(await requestJobsWorkspace() === "admin" ? paths.admin : paths.login);
    userId = session.userId;
    participant = await requestJobsWorkspace() === "participant";
  } else {
    const h = await headers();
    if (siteByHost(h.get("host"))) throw new AccessError("Access denied");
    validateActionOrigin(h.get("origin"), h.get("host"), process.env.APP_ORIGIN);
    userId = (await requireSession()).userId;
  }
  await consumeSecurityBudget(securityKey("authenticated", userId), 300, 60);
  try {
    const operation = String(form.get("operation"));
    // Stale admin and participant forms cannot reopen the retired hiring workflow.
    const retired = form.get("realm") === "jobs"
      ? { error: participant ? "Open Your Levels to continue with your job." : "Manage job levels in Job postings." }
      : null;
    if (retired && ["PRE_OFFER", "APPLICANT_SIA", "ENABLE_AUTO_JOIN", "DISABLE_AUTO_JOIN", "RECRUITMENT"].includes(operation))
      return retired;
    if (form.get("realm") === "jobs" && (operation === "CONFIRM_TRACKER_ADMISSION" || (!participant && operation === "TRACKER_PARTICIPANT")))
      return { error: participant ? "Open My Leads in your job." : "Open the job in Job postings and select Admission verification." };
    if (operation === "CONFIRM_TRACKER_ADMISSION") {
      const reference = await trackerParticipants.confirm(userId, { id: form.get("id"), revision: Number(form.get("revision")),
        admissionReference: form.get("admissionReference"), assignmentId: form.get("assignmentId"), amountINR: form.get("amountINR") });
      for (const path of ["/app/nicejobs", "/gateway", "/sites/jobs/gateway"])
        revalidatePath(path);
      return { success: "Admission confirmed and incentive credited.", reference };
    }
    if (operation === "TRACKER_PARTICIPANT") {
      const intent = form.get("intent");
      const reference = await trackerParticipants.save(userId, {
        intent, name: form.get("name"), programmeId: form.get("programmeId"), status: form.get("status"),
        phone: form.get("phone") ?? "", email: form.get("email") ?? "", notes: form.get("notes") ?? "",
        ...(intent === "create" ? { requestId: form.get("requestId") } : { id: form.get("id"), revision: Number(form.get("revision") ?? NaN) }),
      });
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); revalidatePath("/gateway");
      return { success: "Admission saved", reference };
    }
    if (operation === "BOSS_SIA") {
      if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs");
      await consumeSecurityBudget(securityKey("sia", userId), 30, 60);
      const training=form.get("purpose")==="TRAINING";
      if(form.get("purpose") && !training)throw new AccessError("Assistance purpose unavailable");
      const availability = await niceJobsControlPanel.assistance(userId, { companyId: String(form.get("companyId")), ...(form.get("divisionId") ? { divisionId: String(form.get("divisionId")) } : {}) },training);
      if (availability.state !== "AVAILABLE" || !availability.siaId) throw new AccessError("SIA preparation unavailable");
      const response = await siaService.converse(userId, { siaId: availability.siaId, organizationId: availability.organizationId, message: training?"Prepare training management summary":"Prepare workforce command overview", idempotencyKey: form.get("idempotencyKey") });
      return { response };
    }
    if (operation === "GOAL_PLAN") {
      if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs");
      const result = await goalService.mutate(userId, JSON.parse(String(form.get("command"))));
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return { success: "Recorded", reference: result.id };
    }
    if (operation === "PRE_OFFER") {
      const result = await preOfferService.mutate(userId, JSON.parse(String(form.get("command"))));
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return result.result === "PASS" ? { success: "Recorded" } : { error: "Comprehension check did not pass. Review the video before retrying." };
    }
    if (operation === "APPLICANT_SIA") {
      if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs");
      await consumeSecurityBudget(securityKey("sia", userId), 30, 60);
      const reference = String(form.get("reference"));
      const availability = await siaService.applicantAvailability(userId, reference);
      if (!availability.available || !availability.siaId) throw new NiceJobsError("SIA application guidance is not available yet. You can complete the questions below.");
      const response = await siaService.converse(userId, { siaId: availability.siaId, organizationId: availability.organizationId, applicationReference: reference, audience: "APPLICANT", ...(form.get("thread") ? {thread:form.get("thread")} : {}), message: form.get("message"), idempotencyKey: form.get("idempotencyKey") });
      return { response };
    }
    if (operation === "AUTOMATION") { if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs"); const result = await niceJobsAutomationControl.mutate(userId, JSON.parse(String(form.get("command")))); revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); return { success: result === null ? "Current source condition does not require an action." : Array.isArray(result) ? `${result.length} due jobs checked.` : "Recorded", reference: result && !Array.isArray(result) ? result.id : undefined }; }
    if (operation === "MONTHLY_ACTIVITY") {
      const result = await monthlyActivityPlans.mutate(userId, JSON.parse(String(form.get("command"))));
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return { success: "Monthly activity plan updated.", reference: result.id };
    }
    if (operation === "WORKFORCE_EXCEPTION") { if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs"); const result = await workforceExceptions.mutate(userId, JSON.parse(String(form.get("command")))); revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); return { success: "Recorded", reference: result.id }; }
    if (operation === "FINANCE") {
      if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs");
      const command = JSON.parse(String(form.get("command")));
      const result = await financeService.mutate(userId, command);
      for (const path of ["/app/nicejobs", "/sites/jobs/gateway", "/sites/jobs/admin", "/admin"]) revalidatePath(path);
      const success = result.status === "FAILURE" ? "Reconciliation found discrepancies. Review Exceptions."
        : command.operation === "JOB_BONUS_CREATE" ? "Bonus sent for approval." : "Recorded";
      return { success, reference: result.id };
    }
    if (operation === "PERFORMANCE") { if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs"); const result = await performanceService.mutate(userId, JSON.parse(String(form.get("command")))); revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); return { success: "Saved", reference: result.id }; }
    if (operation === "KNOWLEDGE") { if (form.get("realm") === "jobs") await requirePortalAccess(prisma, userId, "jobs"); const result = await knowledgeService.mutate(userId, JSON.parse(String(form.get("command")))); revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); return { success: "Saved", reference: result.id }; }
    if (form.get("realm") === "jobs" && ["EMPLOYEE", "EMPLOYEE_SIA", "LEAD"].includes(operation)) await requirePortalAccess(prisma, userId, "jobs");
    if (operation === "LEAD") { const result = await leadService.mutate(userId, JSON.parse(String(form.get("command")))); revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); return { success: "Saved", reference: result.id }; }
    if (operation === "EMPLOYEE") {
      await employeeService.mutate(userId, JSON.parse(String(form.get("command"))));
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return { success: "Saved" };
    }
    if (operation === "EMPLOYEE_SIA") {
      await consumeSecurityBudget(securityKey("sia", userId), 30, 60);
      const day = await employeeService.day(userId);
      const identity = await prisma.siaIdentity.findFirst({ where: { status: "ACTIVE" }, select: { id: true }, orderBy: { id: "asc" } });
      if (!identity) throw new AccessError("SIA not configured");
      const response = await siaService.converse(userId, { siaId: identity.id, organizationId: day.assignment.divisionId, audience: "WORKER", ...(form.get("thread") ? {thread:form.get("thread")} : {}), message: form.get("message"), idempotencyKey: form.get("idempotencyKey") });
      return { response };
    }
    if (operation === "LEARNING_CHECKPOINT") {
      if (form.get("realm") === "jobs") await requirePortalAccess(prisma,userId,"jobs");
      const result = await onboardingService.checkpoint(userId, JSON.parse(String(form.get("command"))));
      return { success: "Learning progress saved", reference: result.id };
    }
    if (operation === "ONBOARDING") {
      if (!["true", "false"].includes(String(form.get("own")))) throw new NiceJobsError("Invalid onboarding context");
      const result = await onboardingService.mutate(userId, JSON.parse(String(form.get("command"))), form.get("own") === "true");
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return { success: "Saved", reference: result.reference };
    }
    if (operation === "ENABLE_AUTO_JOIN" || operation === "DISABLE_AUTO_JOIN") {
      if (operation === "ENABLE_AUTO_JOIN" && form.get("agreeJoiningTerms") !== "accepted") throw new NiceJobsError("Agree to these job terms to enable automatic joining.");
      const result = await recruitmentService.setAutoJoin(userId, { reference: form.get("reference"), revision: Number(form.get("revision")),
        digest: operation === "ENABLE_AUTO_JOIN" ? String(form.get("termsDigest") ?? "") : null });
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway"); revalidatePath("/gateway");
      return { success: result.message, reference: result.reference };
    }
    if (operation === "RECRUITMENT") {
      const result = await recruitmentService.mutate(userId, JSON.parse(String(form.get("command"))));
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return { success: result.message, reference: result.reference };
    }
    if (operation === "CONFIGURE") {
      const id = String(form.get("versionId"));
      const { version } = await niceJobsService.detail(userId, id);
      await niceJobsService.edit(userId, id, Number(form.get("revision")), { title: version.title, description: version.description, context: version.context, engagement: version.engagement, divisionIds: version.areas.map(a => a.divisionId), configuration: JSON.parse(String(form.get("configuration"))) });
      revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
      return { success: "Configuration saved" };
    }
    if (retired) return retired;
    const answers = form.has("answers") ? JSON.parse(String(form.get("answers"))) : undefined;
    const result = operation === "CREATE" ? await applicationService.create(userId, { postingRoleId: form.get("postingRoleId") ?? undefined, versionId: form.get("versionId"), divisionId: form.get("divisionId"), answers: answers ?? {} }) : await applicationService.mutate(userId, { reference: form.get("reference"), revision: Number(form.get("revision")), action: operation, ...(form.get("acceptApplicationTerms") === "accepted" ? { acceptApplicationTerms: true } : {}), ...(answers !== undefined ? { answers } : {}), ...(form.get("reason") ? { reason: form.get("reason") } : {}), ...(form.get("candidateMessage") ? { candidateMessage: form.get("candidateMessage") } : {}), ...(form.get("category") ? { category: form.get("category") } : {}), ...(form.get("reviewResult") ? { reviewResult: form.get("reviewResult") } : {}) });
    revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
    return { success: operation === "START" ? "Orientation invitation recorded. This is not an offer." : ["SUBMIT", "COMPLETE_DETAILS"].includes(operation) ? "Application submitted for review: " + result.applicationId : "Saved", reference: result.reference, applicationId: result.applicationId };
  } catch (e) {
    if (e instanceof LeadDuplicateError) return { error: e.message, duplicates: { matches: e.matches, token: e.token } };
    if (e instanceof NiceJobsError) return { error: e.message };
    if (e instanceof AccessError) return { error: "This application or action is not available to your account." };
    if (e instanceof ZodError || e instanceof SyntaxError) return { error: "Check the application fields and configuration." };
    return { error: "Could not save. Refresh and retry. Reference: " + safeDiagnostic("operation_failed") };
  }
}
