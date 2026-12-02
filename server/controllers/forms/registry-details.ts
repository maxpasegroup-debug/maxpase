import { ZodError } from "zod";
import { revalidatePath } from "@server/http/context";
import { AccessError } from "@server/services/authorization/engine";
import { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { RegistryConflictError } from "@server/services/nicejobs/registry-details";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { safeDiagnostic } from "@server/services/security/diagnostics";
import { requireWorkforceFormActor } from "./workforce-actor";

export async function saveRegistryDetails(form: FormData) {
  const userId = await requireWorkforceFormActor(form);
  const kind = form.get("kind");
  const creating = kind === "create-brand";
  const details = kind === "company"
    ? ["displayName", "legalName", "shortName", "companyType", "country", "region", "description"]
    : ["name", "description", "website"];
  try {
    await niceJobsControlPanel.updateRegistry(userId, {
      kind, companyId: form.get("companyId"), divisionId: form.get("divisionId") || undefined,
      ...(!creating && { expected: form.get("expected") }),
      ...(kind === "brand" && { brandId: form.get("brandId") }),
      ...Object.fromEntries(details.filter(key => form.has(key)).map(key => [key, form.get(key)])),
    });
    revalidatePath("/sites/jobs/gateway");
    revalidatePath("/gateway");
    revalidatePath("/app/nicejobs");
    if (creating) return { message: "Brand added." };
    return { message: kind === "company" ? "Company details saved." : "Brand details saved." };
  } catch (error) {
    if (error instanceof RegistryConflictError) return { stale: true, error: error.message };
    if (error instanceof AccessError) return { error: creating ? "You don’t have permission to add brands here." : "You don’t have permission to update this record." };
    if (error instanceof ZodError) {
      if (error.issues.some(issue => issue.path.includes("website"))) return { error: "Enter a valid website address starting with http:// or https://." };
      return { error: "Check the name and details, then try again." };
    }
    if (error instanceof NiceJobsError) return { error: error.message };
    safeDiagnostic("operation_failed");
    return { error: "The changes could not be saved. Reload the record and try again." };
  }
}
