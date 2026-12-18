import { requireWorkforceFormActor } from "./workforce-actor";
import { requestJobsWorkspace } from "@server/services/portals/session";
import { headers, revalidatePath } from "@server/http/context";
import { localPbaDemo } from "@server/services/demo/pba-template";
import { ZodError } from "zod";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { niceJobsService as service } from "@server/services/nicejobs/service";
import { referralService } from "@server/services/nicejobs/referrals";
import { niceJobsSourceService } from "@server/services/nicejobs/source-events";
import { participantManagement } from "@server/services/nicejobs/participant-management";
export type JobActionState = { success?: string; error?: string; createdVersionId?: string; postingStatus?: "drafts" | "published"; businessArea?: { id: string; name: string } };
export async function niceJobsAction(_state: JobActionState, form: FormData): Promise<JobActionState> {
  const userId = await requireWorkforceFormActor(form);
  try {
    const action = String(form.get("operation")), id = String(form.get("id") ?? ""), revision = Number(form.get("revision"));
    const version = { title: form.get("title"), description: String(form.get("description") ?? "") || null, context: String(form.get("context") ?? "") || null, engagement: form.get("engagement"), divisionIds: form.getAll("divisionIds") };
    let createdVersionId: string | undefined;
    switch (action) {
      case "add-business-area": {
        const businessArea = await service.addBusinessArea(userId, form.get("name"));
        revalidatePath("/sites/jobs/gateway");
        return { businessArea };
      }
      case "invite-appointed-director": await participantManagement.invite(userId, id); return { success: "Activation email sent to the appointed Director." };
      case "admin-posting": {
        if (form.get("realm") !== "jobs" || await requestJobsWorkspace() !== "admin") throw new AccessError("Open the admin panel.");
        const titles = form.getAll("jobTitle"), incentives = form.getAll("jobIncentive"), slots = form.getAll("vacancySlots");
        const admissionRates = form.getAll("admissionIncentiveINR").map(value => String(value).trim());
        if (admissionRates.length && admissionRates.length !== titles.length) throw new NiceJobsError("Check the admission incentive for each role.");
        const minimums = form.getAll("minimumCompletedLevels");
        const bonuses = form.getAll("jobBonusAmount").map(v => String(v).trim());
        const conditions = form.getAll("jobBonusCondition").map(v => String(v).trim());
        if ((bonuses.length || conditions.length) && (bonuses.length !== titles.length || conditions.length !== titles.length))
          throw new NiceJobsError("Check the bonus for each role.");
        if (minimums.length && (minimums.length !== titles.length || minimums.some(value => !/^\d+$/.test(String(value)))))
          throw new NiceJobsError("Choose how many completed levels each job requires.");
        const levels = form.getAll("journeyLevel");
        if (levels.length && (levels.length !== titles.length || levels.some(level => !/^([0-5]?)$/.test(String(level)))))
          throw new NiceJobsError("Choose a valid destination for each job.");
        const materials = form.getAll("jobResources").map(value => {
          try { return JSON.parse(String(value)); } catch { throw new NiceJobsError("Check the files and links for each job."); }
        });
        if (materials.length && materials.length !== titles.length) throw new NiceJobsError("Check the resources for each job.");
        const roles = form.getAll("jobRoleId").map((roleId, index) => ({
          id: roleId, title: titles[index], incentive: incentives[index], slots: slots[index] === "" ? null : Number(slots[index]),
          ...(admissionRates[index] && { admissionIncentiveINR: admissionRates[index] }),
          ...(form.has("programmes-" + roleId) && { programmeIds: form.getAll("programmes-" + roleId) }),
          ...(levels.length && { journeyLevel: levels[index] === "" ? undefined : Number(levels[index]) }),
          minimumCompletedLevels: minimums.length ? Number(minimums[index]) : undefined, resources: materials[index],
          ...((bonuses[index] || conditions[index]) && { bonus: { amountINR: bonuses[index], condition: conditions[index] } }),
        }));
        const terms = { ...Object.fromEntries(["location", "workArrangement", "eligibility", "compensation"].map(key => [key, form.get(key)])),
          ...(form.get("durationAmount") && { programmeDuration: { amount: Number(form.get("durationAmount")), unit: form.get("durationUnit") } }),
          ...(form.has("matchHours") && { programmeMatching: { education: form.get("matchEducation") || null, minimumDailyMinutes: Number(form.get("matchHours")) * 60 } }),
          companyName: form.get("companyName"), roles, incentives: "" };
        const result = await service.savePosting(userId, { expectedJourney: form.has("expectedJourney") ? form.getAll("expectedJourney").map(key => key || null) : undefined, intent: form.get("intent"), postingKey: form.get("postingKey"), id: id || undefined,
          revision, title: version.title, description: version.description ?? "", engagement: version.engagement, divisionId: form.get("divisionId"), terms });
        for (const path of ["/sites/jobs/admin", "/admin", "/sites/jobs/opportunities", "/opportunities", "/sites/jobs/gateway"]) revalidatePath(path);
        return { createdVersionId: result.id, postingStatus: result.published ? "published" : "drafts", success: result.published ? "Job published" : "Draft saved" };
      }
      case "create": {
        const draft = await service.create(userId, { ...version, code: form.get("code"), visibility: form.get("visibility") });
        createdVersionId = draft.id;
        break;
      }
      case "edit": {
        const prior = (await service.detail(userId, id)).version;
        await service.edit(userId, id, revision, { ...version, configuration: prior.configuration ? JSON.parse(prior.configuration) : null }); break;
      }
      case "edit-published-job":
      case "edit-listing": {
        if (form.get("realm") !== "jobs" || await requestJobsWorkspace() !== "admin") throw new AccessError("Open the admin panel.");
        if (action === "edit-listing") await service.editListing(userId,id,revision,{title:version.title,description:version.description});
        else createdVersionId = (await service.newVersion(userId,id,revision,true)).id;
        revalidatePath("/sites/jobs/admin"); revalidatePath("/admin");
        break;
      }
      case "version": await service.newVersion(userId, id, revision); break;
      case "unarchive": {
        if (form.get("realm") !== "jobs" || await requestJobsWorkspace() !== "admin") throw new AccessError("Open this action from the admin panel.");
        const draft = await service.unarchive(userId, { id, revision, reason: form.get("reason") });
        createdVersionId = draft.id;
        break;
      }
      case "job-state": {
        const selected = form.getAll("placementLevel");
        if (selected.some(value => !/^[0-5]$/.test(String(value)))) throw new NiceJobsError("Choose a valid job destination.");
        await service.changeJob(userId, { id, revision, to: form.get("to"), reason: form.get("reason"),
          ...(selected.length > 0 && {placementLevels: selected.map(Number), expectedJourney: form.getAll("expectedJourney").map(key => key || null)}) },
          form.get("realm") === "jobs" && await requestJobsWorkspace() === "admin");
        revalidatePath("/sites/jobs/admin");
        break;
      }
      case "job-visibility": await service.visibility(userId, { id, revision, to: form.get("to"), reason: form.get("reason") }); break;
      case "assign": await service.assign(userId, { personId: form.get("personId"), versionId: form.get("versionId"), divisionId: form.get("divisionId"), managerId: String(form.get("managerId") ?? "") || null }); break;
      case "lifecycle": await service.transition(userId, { id, revision, to: form.get("to"), reason: form.get("reason") }); break;
      case "referral-link": await referralService.create(userId, id || undefined); break;
      case "pba-demo-verify":
      case "pba-demo-refund": {
        const host = (await headers()).get("host");
        if (form.get("realm") !== "jobs" || !localPbaDemo(host)) throw new AccessError("Unavailable");
        const { pbaDemoAdmin, PbaReviewError, withPbaDemo } = await import("@server/services/demo/pba-admissions");
        if (await pbaDemoAdmin() !== userId) throw new AccessError("Unavailable");
        const applicationId = Number(id);
        if (!Number.isSafeInteger(applicationId) || applicationId < 1) return { error: "Choose a demo application." };
        try {
          withPbaDemo(host, store => store.review(applicationId, action === "pba-demo-verify" ? "verify" : "refund", userId, String(form.get("enrollment") ?? "")));
        } catch (error) {
          if (error instanceof PbaReviewError) return { error: error.message };
          throw error;
        }
        break;
      }
      case "admission-record": await referralService.record(userId, {
        token: form.get("token"), enquiryId: String(form.get("enquiryId") ?? "").trim() || undefined,
        externalApplicationId: String(form.get("externalApplicationId") ?? "") || undefined,
        externalAdmissionId: form.get("externalAdmissionId"), eventReference: form.get("eventReference"), evidenceReference: form.get("evidenceReference"),
      }); break;
      case "admission-decide": await referralService.decide(userId, { id, decision: form.get("decision"), evidenceReference: form.get("evidenceReference") }); break;
      case "source-create": await niceJobsSourceService.create(userId, { companyId: form.get("companyId"), name: form.get("name"), credentialReference: form.get("credentialReference") }); break;
      case "source-activate": await niceJobsSourceService.activate(userId, { id, approvalReference: form.get("approvalReference") }); break;
      case "source-review": await niceJobsSourceService.review(userId, { id, decision: form.get("decision"), evidenceReference: form.get("evidenceReference") }); break;
      case "source-reconcile": await niceJobsSourceService.reconcile(userId, { id, referralToken: form.get("referralToken"), evidenceReference: form.get("evidenceReference") }); break;
      case "source-manual": await niceJobsSourceService.submitManual(userId, { connectionId: form.get("connectionId"), evidenceReference: form.get("evidenceReference"), event: { eventId: form.get("eventId"), companyId: form.get("companyId"), opportunityId: form.get("opportunityId"), referralToken: form.get("referralToken"), type: form.get("eventType"), occurredAt: form.get("occurredAt"), externalApplicationId: String(form.get("externalApplicationId") ?? "") || undefined, externalAdmissionId: String(form.get("externalAdmissionId") ?? "") || undefined, externalTransactionId: String(form.get("externalTransactionId") ?? "") || undefined, amountMinor: String(form.get("amountMinor") ?? "") || undefined, currency: String(form.get("currency") ?? "") || undefined } }); break;
      default: throw new NiceJobsError("Unknown operation");
    }
    revalidatePath("/app/nicejobs"); revalidatePath("/sites/jobs/gateway");
    return createdVersionId ? { success: "Draft saved", createdVersionId } : { success: "Saved" };
  } catch (e) {
    if (e instanceof NiceJobsError) return { error: e.message };
    if (e instanceof AccessError) return { error: "You do not have permission for this operation." };
    if (e instanceof ZodError && e.issues.some(issue => issue.path.includes("resources")))
      return { error: "Give each resource a title and an HTTPS link or an uploaded file." };
    if (e instanceof ZodError) return { error: "Check the required fields and business areas." };
    return { error: "The change could not be saved. Refresh and retry. Reference: " + safeDiagnostic("operation_failed") };
  }
}
