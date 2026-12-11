"use server";
import type * as Controller from "@server/controllers/forms/workforce";
import { redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { submitForm } from "./submit-form";
export type { JobActionState } from "@server/controllers/forms/workforce";

export async function niceJobsAction(...args: Parameters<typeof Controller.niceJobsAction>): ReturnType<typeof Controller.niceJobsAction> {
  const form = args[1];
  const state = await submitForm<Controller.JobActionState>("workforce/nice-jobs", form);
  if (state.postingStatus && state.createdVersionId) {
    const { paths } = await requestPortal("jobs");
    redirect(paths.admin + "?" + new URLSearchParams({ view: state.postingStatus, savedJob: state.createdVersionId }));
  }
  if (state.createdVersionId && ["unarchive", "edit-published-job", "create-launch-draft"].includes(String(form.get("operation")))) {
    const { paths } = await requestPortal("jobs");
    const query = new URLSearchParams({ view: "templates", versionId: state.createdVersionId, section: "setup", editor: "job-basics" });
    redirect(`${paths.admin}?${query}`);
  }
  if (state.createdVersionId && form.get("realm") === "jobs" && form.get("openDraft") === "1") {
    const query = new URLSearchParams({ view: "templates", versionId: state.createdVersionId });
    const { paths } = await requestPortal("jobs");
    redirect(`${paths.gateway}?${query}`);
  }
  return state;
}
