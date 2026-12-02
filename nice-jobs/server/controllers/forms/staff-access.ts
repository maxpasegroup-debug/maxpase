import { requireWorkforceFormActor } from "./workforce-actor";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { staffRoleManagement } from "@server/services/nicejobs/staff-role-management";
import { z } from "zod";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export async function changeStaffAccess(form: FormData) {
  const userId = await requireWorkforceFormActor(form);
  try {
    await staffRoleManagement.change(userId, { operation: form.get("operation"), expected: form.get("expected"),
      appointmentId: form.get("appointmentId"), reason: form.get("reason"), roleId: form.get("roleId") || undefined, confirmed: form.get("confirmed") === "on" });
    return { message: "Staff access updated. The change is in audit history." };
  } catch (error) {
    if (error instanceof z.ZodError) return { error: "Select an action, give a reason and confirm the change." };
    if (error instanceof AccessError || error instanceof NiceJobsError) return { error: error.message };
    safeDiagnostic("operation_failed"); return { error: "Reload the staff record and try again." };
  }
}
