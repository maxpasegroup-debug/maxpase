import { requireWorkforceFormActor } from "./workforce-actor";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { staffRoleManagement } from "@server/services/nicejobs/staff-role-management";
import { adminPermissions } from "@server/services/nicejobs/admin-permissions";
import { z } from "zod";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export async function changeStaffAccess(form: FormData) {
  const userId = await requireWorkforceFormActor(form);
  try {
    const command = { operation: form.get("operation"), expected: form.get("expected"), reason: form.get("reason"), confirmed: form.get("confirmed") === "on" };
    if (command.operation === "GRANT_COMPANY" || command.operation === "REVOKE_COMPANY") {
      await adminPermissions.change(userId, { ...command, membershipId: form.get("membershipId") });
    } else {
      await staffRoleManagement.change(userId, { ...command, appointmentId: form.get("appointmentId"), roleId: form.get("roleId") || undefined });
    }
    return { message: "Staff access updated. The change is in audit history." };
  } catch (error) {
    if (error instanceof z.ZodError) return { error: "Select an action, give a reason and confirm the change." };
    if (error instanceof AccessError || error instanceof NiceJobsError) return { error: error.message };
    safeDiagnostic("operation_failed"); return { error: "Reload the staff record and try again." };
  }
}
