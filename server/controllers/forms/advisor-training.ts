import { Prisma } from "@prisma/client";
import { z } from "zod";
import { revalidatePath } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { getWorkspacePortalSession, requestJobsWorkspace } from "@server/services/portals/session";
import { advisorTraining } from "@server/services/nicejobs/advisor-training";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { AccessError } from "@server/services/authorization/engine";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { consumeSecurityBudget, RateLimitError, securityKey } from "@server/services/security/rate-limit";

export async function advisorLessonForm(form: FormData) {
  const { site, paths } = await requestPortal("jobs", true);
  const workspace = await requestJobsWorkspace();
  const session = await getWorkspacePortalSession(site);
  if (!session) return { error: "Sign in again to continue with training." };
  const operation = form.get("operation");
  try {
    await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
    let message: string;
    if (workspace === "admin" && operation === "publish") {
      const audience = form.get("jobKey");
      await advisorTraining.publish(session.userId, { id: form.get("id"), divisionId: form.get("divisionId"),
        ...(audience !== null && { jobKey: audience === "general" ? null : audience }),
        ...(form.get("journeyLevel") && { journeyLevel: Number(form.get("journeyLevel")) }),
        ...(form.get("newLevelTitle") && { newLevelTitle: form.get("newLevelTitle") }),
        title: form.get("title"), instructions: form.get("instructions"), resources: JSON.parse(String(form.get("resources"))) });
      message = "Training published to the selected audience.";
      revalidatePath(paths.admin + "/workspaces/programme-management");
    } else if (workspace === "participant" && operation === "submit") {
      await advisorTraining.submit(session.userId, { lessonId: form.get("id"), attempt: Number(form.get("attempt")), response: form.get("response") });
      message = "Practice submitted for review.";
    } else if (workspace === "admin" && operation === "review") {
      await advisorTraining.decide(session.userId, { id: form.get("id"), status: form.get("decision"), feedback: form.get("feedback") });
      message = "Feedback sent to the participant.";
    } else return { error: "Open this action from your training dashboard." };
    revalidatePath(paths.admin);
    revalidatePath(paths.gateway);
    return { message };
  } catch (error) {
    if (error instanceof NiceJobsError || error instanceof AccessError || error instanceof RateLimitError) return { error: error.message };
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      if (operation === "review") return { error: "Add feedback for the participant, then choose Mark complete or Request revision." };
      if (operation === "submit") return { error: "Enter a practice response of up to 4,000 characters." };
      return { error: "Check the lesson title, practice task and resources. Each resource needs a title and either text, an HTTPS link or a file." };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "This item was already saved. Refresh to see its current status." };
    safeDiagnostic("operation_failed");
    return { error: "We couldn’t save this training update. Please try again." };
  }
}
