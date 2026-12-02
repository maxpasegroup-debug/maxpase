import { z } from "zod";
import { mentorControl } from "@server/services/nicejobs/mentor-control";
import { requireWorkforceFormActor } from "./workforce-actor";
import { AccessError } from "@server/services/authorization/engine";
import { NiceJobsError } from "@server/services/nicejobs/input";
import { safeDiagnostic } from "@server/services/security/diagnostics";

export async function saveMentorScenarioForm(form: FormData): Promise<{ message?: string; error?: string }> {
  try {
    const userId = await requireWorkforceFormActor(form);
    const operation = String(form.get("operation"));
    await mentorControl.save(userId, { operation, topic: form.get("topic"), revision: z.coerce.number().int().nonnegative().parse(form.get("revision")),
      ...(operation === "SAVE" && { guide: { enabled: form.get("enabled") === "on", title: form.get("title"), introduction: form.get("introduction"),
        turns: [0,1,2].map(n => ({ question: form.get("question" + n), guidance: form.get("guidance" + n) })) } }) });
    return { message: ({ SAVE: "Draft saved.", SUBMIT: "Submitted for independent review.", RETURN: "Returned for editing.", PUBLISH: "Scenario published.", RESTORE: "Previous version copied to a new draft." } as Record<string,string>)[operation] };
  } catch (error) {
    if (error instanceof z.ZodError) return { error: "Check the scenario fields and try again." };
    if (error instanceof NiceJobsError || error instanceof AccessError) return { error: error.message };
    safeDiagnostic("operation_failed");
    return { error: "Reload the scenario and try again." };
  }
}
