import { NiceJobsError } from "@server/services/nicejobs/input";
import { niceJobsPortalSettings } from "@server/services/nicejobs/portal-settings";
import { getSession } from "@server/services/auth/session";
import { AccessError } from "@server/services/authorization/engine";
import { RateLimitError } from "@server/services/security/rate-limit";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { ZodError } from "zod";
import { revalidatePath } from "@server/http/context";

export type IntroVideoActionState = { message?: string; error?: string };
export async function publishNiceJobsIntroVideo(_state: IntroVideoActionState, form: FormData): Promise<IntroVideoActionState> {
  const user = await getSession();
  if (!user) return { error: "Sign in with an authorized Boss account." };
  try {
    const result = await niceJobsPortalSettings.updateIntroVideo(user.userId, { title: form.get("title"), fileId: form.get("fileId") });
    return { message: `Published “${result.title}”. The public intro now uses the new video.` };
  } catch (error) {
    if (error instanceof ZodError) return { error: "Enter a title and upload an MP4 or WebM video first." };
    if (error instanceof AccessError) return { error: "This Boss account cannot manage the Nice Jobs introduction video." };
    if (error instanceof RateLimitError) return { error: error.message };
    safeDiagnostic("operation_failed");
    return { error: "Could not publish the video. Try again later." };
  }
}

export async function publishFutureChapters(_state: IntroVideoActionState, form: FormData): Promise<IntroVideoActionState> {
  try {
    const { getWorkspacePortalSession } = await import("@server/services/portals/session");
    const { requestPortal } = await import("@server/services/portals/request");
    const { futureChapters } = await import("@server/services/nicejobs/future-chapters");
    const session = form.get("realm") === "jobs" ? await getWorkspacePortalSession((await requestPortal("jobs",true)).site) : await getSession();
    if (!session) return {error:"Sign in with a publishing account."};
    await futureChapters.publish(session.userId, {expected:form.get("expected") || null,
      ...(form.has("job1") && { levelJobs: [1,2,3,4,5].map(level => form.has("job"+level) ? form.get("job"+level) || null : undefined) }),
      ...(form.has("title1") && {welcome:{title:form.get("title1"),description:form.get("description1")}}),
      ...(form.has("catalogOrder") ? { jobOrder: form.getAll("orderedJob"),
        ...(form.has("lessonDays") && { limits: form.getAll("lessonDays").map(value => value === "" ? null : Number(value)) }) } : {chapters:[4,5].map(level => ({title:form.get("title"+level),description:form.get("description"+level)}))})});
    for (const path of ["/sites/jobs/admin", "/sites/jobs/admin/workspaces/templates", "/sites/jobs/gateway", "/admin", "/app/nicejobs"]) revalidatePath(path);
    return {message:form.has("lessonDays") ? "Job order and lesson deadlines saved." : "Level order saved."};
  } catch (error) {
    if (error instanceof ZodError) return {error:form.has("catalogOrder") ? "Choose a job for each level and enter a positive whole number of days or leave it blank." : "Enter a title and a short description for both previews."};
    if (error instanceof AccessError) return {error:"Journey publication is unavailable for this account."};
    if (error instanceof NiceJobsError) return {error:error.message};
    safeDiagnostic("operation_failed");
    return {error:"Could not save the level order. Refresh and try again."};
  }
}
