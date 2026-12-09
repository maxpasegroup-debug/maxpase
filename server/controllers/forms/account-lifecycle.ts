import { z } from "zod";
import { revalidatePath } from "@server/http/context";
import { AccessError } from "@server/services/authorization/engine";
import { participantManagement } from "@server/services/nicejobs/participant-management";
import { staffRoleManagement } from "@server/services/nicejobs/staff-role-management";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { requestJobsWorkspace } from "@server/services/portals/session";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { requireWorkforceFormActor } from "./workforce-actor";

export async function changeAccountLifecycle(form: FormData) {
  if (form.get("realm") !== "jobs" || await requestJobsWorkspace() !== "admin") return { error: "Open this action from the admin panel." };
  const userId = await requireWorkforceFormActor(form);
  try {
    const directory = z.enum(["participant", "staff"]).parse(form.get("directory"));
    const service = directory === "staff" ? staffRoleManagement : participantManagement;
    await service.changeAccount(userId, { targetId: form.get("targetId"), operation: form.get("operation"),
      expected: form.get("expected"), reason: form.get("reason"), confirmed: form.get("confirmed") === "on" });
    revalidatePath("/sites/jobs/admin");
    revalidatePath("/admin");
    return { message: "Account updated. The change is recorded in the account history." };
  } catch (error) {
    if (error instanceof z.ZodError) return { error: "Choose an action, enter a reason of 5–400 characters and confirm the change." };
    if (error instanceof AccessError || error instanceof NiceJobsError) return { error: error.message };
    safeDiagnostic("operation_failed");
    return { error: "Refresh the account and try again." };
  }
}
