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
    const jobKey = form.get("jobKey");
    if (workspace === "admin" && (typeof jobKey !== "string" || !jobKey.trim() || jobKey === "general"))
      return { error: "Open a job in Job postings to manage its lessons and practice reviews." };
    let message: string;
    if (workspace === "admin" && operation === "publish") {
      await advisorTraining.publish(session.userId, { id: form.get("id"), divisionId: form.get("divisionId"),
        jobKey,
        ...(form.get("journeyLevel") && { journeyLevel: Number(form.get("journeyLevel")) }),
        ...(form.get("newLevelTitle") && { newLevelTitle: form.get("newLevelTitle") }),
        publication: form.get("publication") ?? "PUBLISHED", materialIds: form.getAll("materialIds"), title: form.get("title"), tasks: JSON.parse(String(form.get("tasks"))), resources: JSON.parse(String(form.get("resources"))) });
      message = form.get("publication") === "DRAFT" ? "Lesson saved as a draft." : "Lesson published for this job.";
    } else if (workspace === "admin" && operation === "organize") {
      await advisorTraining.organize(session.userId, { jobKey, id: form.get("id"), revision: Number(form.get("revision")), action: form.get("lessonAction") });
      message = "Lesson list updated.";
    } else if (workspace === "admin" && operation === "updateContent") {
      await advisorTraining.updateContent(session.userId, { jobKey, id: form.get("id"), revision: form.get("revision"), title: form.get("title") ?? undefined, materialIds: form.getAll("materialIds"),
        tasks: JSON.parse(String(form.get("tasks"))), resources: JSON.parse(String(form.get("resources"))) });
      message = "Lesson content updated.";
    } else if (workspace === "participant" && operation === "openTimedLesson") {
      await advisorTraining.openTimedLesson(session.userId, String(form.get("id")), Number(form.get("cycle")));
      message = "Lesson opened.";
    } else if (workspace === "participant" && (operation === "visit" || operation === "completeReading")) {
      await advisorTraining.recordLesson(session.userId, String(form.get("id")), operation === "completeReading", Number(form.get("cycle")));
      if (operation === "visit") return { message: "Lesson position saved." };
      message = "Lesson completed.";
    } else if (workspace === "participant" && operation === "submit") {
      if (!form.get("taskId") || !form.get("practiceRevision")) return { error: "Copy your draft and refresh this lesson before submitting." };
      await advisorTraining.submit(session.userId, { lessonId: form.get("id"), taskId: form.get("taskId"), attempt: Number(form.get("attempt")),
        practiceRevision: form.get("practiceRevision"), response: form.get("response") });
      message = "Task submitted for review.";
    } else if (workspace === "admin" && operation === "review") {
      await advisorTraining.decide(session.userId, { jobKey, id: form.get("id"), status: form.get("decision"), feedback: form.get("feedback") });
      message = "Feedback sent to the participant.";
    } else return { error: "Open this action from your training dashboard." };
    if (workspace === "admin") revalidatePath(paths.admin + "/workspaces/templates");
    revalidatePath(paths.admin);
    revalidatePath(paths.gateway);
    return { message };
  } catch (error) {
    if (error instanceof NiceJobsError || error instanceof AccessError || error instanceof RateLimitError) return { error: error.message };
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      if (operation === "review") return { error: "Add feedback for the participant, then choose Mark complete or Request revision." };
      if (operation === "submit") return { error: "Enter a practice response of up to 4,000 characters." };
      return { error: "Include a practice task or a resource. Each resource needs a title and either text, an HTTPS link or a file." };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "This item was already saved. Refresh to see its current status." };
    safeDiagnostic("operation_failed");
    return { error: "We couldn’t save this training update. Please try again." };
  }
}
